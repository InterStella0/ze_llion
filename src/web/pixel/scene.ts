import { DEATH_SECONDS, MAX_HEARTS, MAX_PLAYERS, PAUSE_SECONDS, START_HEARTS, type Gone, type Scored, type SwarmAnswer } from "../../shared/room";
import { METERS_PER_POINT, TIERS } from "../../shared/types";
import { ZONES, formatMeters, lightOf } from "../depth";
import { t } from "../language";
import { ascentSeconds, fullAir, humansWon, leads, type Game, type Lamp } from "../state";
import { Ambient } from "./creatures";
import { FONTS, descent, drawSelection, drawText, fit, measure, pitch, plain, rise, wrap, type Font } from "./font";
import { dither, hash, nameInk, type Frame, type Light } from "./frame";
import { TRIGGER_UNPRESSED, drawPressedTrigger, triggerLight } from "./triggers";
import { SUITS, WORN, over } from "./suits";
import { bite, humansLeft, pending, shown, stillHuman, type Crowd } from "../crowd";
import { ZOMBIES } from "./zombies";
import { drawFeed } from "./feed";
import { mapSays, shownChat, someoneSays } from "../chat";
import { drawChat } from "./chatbox";
import { chasersFor, deathFade, join, liftOf, pursue, zombieOf, type Prey, type Pursuit, type PursuitState } from "./pursuit";
import { tierGlow, tierInk, tierNote } from "./tiers";
import { drawBackdrop, riseAt, surfaceAt, todaysTheme, type GateState, type Theme } from "./themes";
import type { Surface } from "../sfx";
import { FLASHLIGHT_CALLED, FLASHLIGHT_OFF, FLASHLIGHT_ON, LEADER_INK, STEP, beam, drawLeaderGlow, humanGlow, humanRows, humanWalk, isLeader, standing, walkRows } from "./people";
import { drawCrown, drawMark, drawMuted } from "./ui";

/**
 * The dive goes from left to right: the further the diver has gone, the further right they are. This is the world column
 * at a distance, on a curve: early on a metre is drawn wider than later, so a common answer at the start still moves the
 * diver well along, and a long dive is not endlessly wide.
 */
function colOf(depth: number): number {
  return Math.round(50 * (Math.sqrt(depth + 2000) - Math.sqrt(2000)));
}
function depthAt(col: number): number {
  return (col / 50 + Math.sqrt(2000)) ** 2 - 2000;
}
/**
 * For the map viewer (`/dev/maps`): the depth at which, alone on a map in a frame `width` across, the human has their
 * middle `along` columns from the way in. Never above the surface, so the first columns are seen as a dive starts.
 */
export function depthOnMap(along: number, width: number): number {
  const diverX = width >= 300 ? MAP_DIVER_X : Math.round(width * 0.58);
  return Math.max(0, depthAt(along - 10 - diverX - 24));
}
const CHAIN_X = 84;
/** The screen column of the left edge of the diver in focus: the world moves past them. */
const DIVER_X = 84;
/** In a glance the diver stands this far in from the right edge, and the words stand left of it. */
const GLANCE_LINE = 28;
/**
 * On a map a dive ends as a ZE round does: the humans run on to the ramp, up it into the bunker, and turn to hold it.
 * They shoot the zombies coming up the ramp for `BUNKER_WAIT` seconds, and then its floor door slides shut over the ramp
 * in `BUNKER_SHUT` seconds, shoving them back down under the floor, where they are stuck. They run on `RUN_ON_COLUMNS` columns in
 * `RUN_ON` seconds; the screen goes dark for `CUT` either side of the cut to the ramp, which comes into view with the
 * player `RAMP_LEAD` columns before its top; `RAMP_UP` seconds later the player stops `RAMP_STOP` columns before the
 * bunker's end wall, and the humans turn to hold it. A ramp within `RAMP_NEAR` columns is run all the way to, with no cut.
 * If too few humans are left to hold it, the door stays open. Once it is shut the base is nuked (`NUKE_AT` seconds into
 * the hold): the screen fades in to white and back out over `nukeFlash`, and the zombies are gone.
 */
const RUN_ON = 1.1;
const RUN_ON_COLUMNS = 120;
const CUT = 0.3;
const RAMP_UP = 2.2;
// Held long enough for the base's countdown to the nuke (see `nuke` in sound.ts).
const BUNKER_WAIT = 3.5;
const BUNKER_SHUT = 1.2;
/** As the door is shut, as the feed's lines of the zombies killed by the map start (`SLAIN_FROM` in state.ts). */
const NUKE_AT = BUNKER_WAIT + BUNKER_SHUT;
/** How white the screen is `t` seconds after the nuke: in over 0.3 s, held, and out by 2.5 s. */
export const nukeFlash = (t: number) => (t < 0 ? 0 : t < 0.3 ? t / 0.3 : t < 0.7 ? 1 : Math.max(0, 1 - (t - 0.7) / 1.8));
const RAMP_LEAD = 120;
const RAMP_STOP = 22;
const RAMP_NEAR = 360;
/**
 * The zombies that come after the humans to the ramp, from `ZOMBIES_FROM` columns before its top, one every
 * `ZOMBIE_EVERY` seconds, walking `ZOMBIE_SPEED` columns a second: the first is at the ramp as the humans turn.
 */
const ATTACKERS = ["shambler", "hoodie", "brute", "skeleton", "parasite", "shambler", "demon", "hoodie"] as const;
const ZOMBIES_FROM = 110;
const ZOMBIE_EVERY = 0.45;
const ZOMBIE_SPEED = 40;

/** The end of a dive on a map, `t` seconds in: see `RUN_ON`. `chase` is how long the zombies have been coming. */
type Escape = { camera: number; dark: number; hold: number; chase: number; top: number };
/** `walked` is how far one still coming has come, for its walk; one held back has none. `lift` is how high it has jumped. */
type Attacker = { x: number; kind: (typeof ATTACKERS)[number]; seed: number; walked: number | null; fade?: number; lift?: number };

/**
 * Where the camera is `t` seconds into the end of a dive that stopped at column `from`, how dark the cut makes the
 * screen, how long the humans have held the bunker (0 until they are up the ramp), and the column the ramp's top is at.
 */
function escape(theme: Theme, from: number, startCol: number, t: number): Escape {
  const loop = theme.section * theme.sections;
  // The camera's column is the player's left edge: their middle is 10 on.
  const stop = startCol + theme.ramp.to - RAMP_STOP - 10;
  const k = Math.max(0, Math.ceil((from + 30 - stop) / loop));
  const end = stop + k * loop;
  const top = startCol + theme.ramp.from + theme.ramp.run + k * loop;
  const hold = Math.max(0, t - RUN_ON - CUT - RAMP_UP);
  const chase = Math.max(0, t - RUN_ON - CUT);
  if (end - from <= RAMP_NEAR) {
    const p = Math.min(1, t / (RUN_ON + CUT + RAMP_UP));
    return { camera: from + (end - from) * (1 - (1 - p) ** 2), dark: 0, hold, chase, top };
  }
  if (t < RUN_ON) {
    const p = t / RUN_ON;
    return { camera: from + RUN_ON_COLUMNS * p * p, dark: Math.max(0, (t - RUN_ON + CUT) / CUT), hold, chase, top };
  }
  const lead = top - RAMP_LEAD;
  const p = Math.min(1, (t - RUN_ON) / (CUT + RAMP_UP));
  return { camera: lead + (end - lead) * (1 - (1 - p) ** 2), dark: Math.max(0, 1 - (t - RUN_ON) / CUT), hold, chase, top };
}

/** A sprite facing the other way. */
const mirror = (rows: string[]) => rows.map((row) => [...row].reverse().join(""));
/** On a wide screen on a map: as far on as a diver may stand before the words on the right would be over them. */
const MAP_DIVER_X = 148;
/** How the crowd behind the player stands: in rows, the first this far behind and each next one this much further. */
const CROWD_ROWS = 3;
const CROWD_FIRST = 18;
const CROWD_GAP = 12;
/** In a dive on a map the crowd packs in to leave this much of the screen behind it, for the zombies coming after them. */
const CHASE_ROOM = 56;
/** How fast the others walk to their places in the crowd, in columns a second; slower than this they are standing. */
const CROWD_WALK = 55;
const CROWD_STILL = 3;
/** How long one who has turned is seen as a zombie before they are left behind. */
const TURNED_SECONDS = 2;
/** Columns walked between one foot down and the other: half a walk cycle. */
const FOOTFALL = 3 * STEP;
/** The frame of its walk a zombie holds through a bunny hop. */
const HOP_STRIDE = 1;
const nameHash = (name: string) => [...name].reduce((h, c) => (h * 31 + c.codePointAt(0)!) >>> 0, 7);
/** World columns count right from the diver's place at 0 m. The way in, the start of every line, is just left of it. */
const START_COL = -34;
/** Rows between the lanes of a room's divers in a dive, all going the same way, and how many lanes there are. */
const LANE = 8;
const LANES = 3;
/** Rows from the top of a diver to the floor under them. */
const FEET = 29;
/** Columns of rock generated left of column 0, so that array indices stay positive. */
const PAD = 300;
const SOFT_EDGE = 44;
const ROWS = PAD + colOf(11000) + 300;
/** The way has no end: past the rock that was generated, it repeats. */
function rockAt(col: number): number {
  const r = col + PAD;
  return r < 1 ? 1 : r <= ROWS - 3 ? r : PAD + ((r - PAD) % (ROWS - 3 - PAD));
}

/** A `note` says what went wrong. */
export type Menu = { items: string[]; choice: number; note?: string };
const MENU_ROW = 13;
/** How tall a key drawn on a phone is: its box, two pixels taller than the one of a keyboard. */
const KEY_TALL = 11;
/** How far above the typing the line that tells whose turn it is stands. */
const TURN_ABOVE = 10;
/** How many rows a map's floor takes under the row it is walked on: its plate and front edge. */
const FLOOR_DEEP = 11;
/** On the title screen of a map on a wide screen, how far the game's name and the line under it end before the menu. */
const TITLE_GAP = 14;

/** A diver's lantern, drawn only in the sea: on a map a human holds a flashlight. */
const LANTERN = [".rRo.", "rRRRo", ".aca.", "accca", ".aca.", "rRRRo", ".rRo."];
const LANTERN_OUT = [".rrR.", "rrrrR", ".434.", "43334", ".434.", "rrrrR", ".rrR."];
const LANTERN_CALLED = [".rrR.", "rrrrR", ".xxx.", "xxcxx", ".xxx.", "rrrrR", ".rrR."];
/** The forward sign after the key that goes on, as "»" on a ZE round's banner. */
const FORWARD = ["7.7..", ".7.7.", "..7.7", ".7.7.", "7.7.."];
const UP = ["..6..", ".666.", "66666"];
const DOWN = ["66666", ".666.", "..6.."];
const LEFT = ["..6", ".66", "666", ".66", "..6"];
const RIGHT = ["6..", "66.", "666", "66.", "6.."];
const HEART = ["xx.xx", "xxxxx", "xxxxx", ".xxx.", "..x.."];
const SPENT = ["55.55", "5.5.5", "5...5", ".5.5.", "..5.."];
const OUT = ["rrrrR", ".434.", "43334", ".434.", "rrrrR"];
const SUB = [
  "..........................x",
  "..........................5",
  ".......................4555556",
  "......................455555556",
  "......................45X555X56",
  "......................455555556",
  "......................455555556",
  "...............334444555555555555555555555566",
  "...........334444444455555555555555555555555555666",
  ".5.....334444444444445555555555555555555555555555666",
  ".5...3344444X444444445555555X5555555555555X55555555666",
  "55.334444444444444444555555555555555555555555555555666x",
  "55334444444444444444455555555555555555555555555555666",
  "55.334444444444444444555555555555555555555555555555",
  ".5...33333333333333335555555555555555555555555555",
  ".5.......33333333333333333333333333333333333333",
];
const CLAMP_SHUT = ["...66...", "...67...", "67777776", "7......7", "7......7"];
const CLAMP_OPEN = ["...66...", "...67...", "67777776", ".7....7."];
const BUOY = ["..X..", "..5..", ".rRo.", "rRRRo", ".rrR."];
const DARKER: Record<string, string> = { "6": "5", "5": "4", "4": "3", "3": "2", "2": "1", "1": "0", x: "r", r: "0", R: "r", o: "R", a: "o", c: "a" };
/** The same, for every colour a suit is made of: a diver sinking out of sight goes all the way to black. */
const DEEPER: Record<string, string> = { ...DARKER, "7": "6", w: "m", m: "T", T: "t", t: "1", l: "G", G: "g", g: "1", v: "2" };
/** In seconds from the start of the drop-off. */
const RELEASE = 1.4;
const LEAVE = 1.9;
const CLAMPED = 7;

/** A diver of a room. */
export type Crew = {
  /** The line they hang on, counted from the left. */
  slot: number;
  suit: number;
  name: string;
  lit: boolean;
  focus: boolean;
  /** Metres. */
  depth: number;
  lamps?: Lamp[];
  /** Whether they lead the round; without it, whether their answers have made them its leader. */
  leader?: boolean;
  depthLabel?: boolean;
  hearts?: number;
  /** Hauled up in "longest". */
  out?: boolean;
  /** Their turn ended `dying` seconds ago and put them out of the dive. */
  dying?: number;
  /** Their answers are being played back in a swarm: they sink faster, to keep up with the answers as they come out. */
  quick?: boolean;
  /** Being hauled up at the end of a dive: shown exactly at `depth`, which is given afresh every frame. */
  hauled?: boolean;
  host?: boolean;
  /** A host is never muted. */
  muted?: boolean;
  /** They went out of the room `t` seconds ago. */
  going?: { how: Going; t: number };
  /** The crown came to them `t` seconds ago, from the diver named `from`. */
  crowned?: { from: string; t: number };
  /** In a room before a dive: the player's own diver. */
  you?: boolean;
  /** In a room before a dive: how deep they went in the last dive. */
  lastDepth?: number;
  /** In a room before a dive: the host called them to get ready `called` seconds ago, and they are still not. */
  called?: number;
  /**
   * In a room before a dive: how many times they have spoken there; in a swarm, how many answers they have given to the
   * prompt.
   */
  spoken?: number;
  /** The player's own diver: seconds since they made or joined the room, while how to talk is shown. */
  joined?: number;
};
/** What a diver of a room last said, `age` seconds ago, by the name they are hung by. */
export type Chat = { name: string; text: string; age: number; bad?: boolean };
/** What the player is typing to say, and the name their diver is hung by. */
export type Draft = { name: string; text: string };
/** How long what is said stays over the diver, in seconds: long enough to read, longer for more words. */
const speechSeconds = (text: string) => 4 + 0.1 * text.length;
/** For how much of the end of that it is dim, in seconds. */
const SPEECH_FADE = 0.6;
/** How a diver leaves the sea: out of the room, or into it as a ghost, which is not seen there. */
export type Going = Gone | "ghost";
/** How long a diver who went out of the room is seen going, in seconds. */
export const GOING_SECONDS: Record<Going, number> = { left: 1.4, removed: 1, banned: 2.6, ghost: 1.8 };
/** How long one becoming a ghost takes to turn into one, before they fade away, in seconds. */
const HAUNT = 0.6;
/** When the line of a banned diver snaps, and how long one removed is jolted before they are yanked up. */
const SNAP = 0.6;
const JOLT = 0.25;
/** How long the lantern of a diver the host called blinks red, in seconds. */
export const CALL_SECONDS = 3;
/** Whether a called diver's lantern is in a red blink. */
const alarmed = ({ lit, called }: Pick<Crew, "lit" | "called">) => !lit && called !== undefined && Math.floor(called * 3) % 2 === 0;

/** How long the crown flies from one host to the next, and how long it glints once it is there. */
export const CROWN_SECONDS = 0.9;
export const GLINT_SECONDS = 0.6;

/**
 * Where a diver who went out of the room is as they go: how far down (up, below 0) and across from their place, how
 * far they have faded (0 to 1), how far they are a ghost (0 to 1), and whether their lantern still burns. One who left
 * or was removed is hauled back along their line, out of sight `hidden` pixels to the left, as their time runs out.
 */
function going({ how, t }: NonNullable<Crew["going"]>, hidden: number): { dy: number; dx: number; fade: number; lit: boolean; spirit: number } {
  if (how === "ghost") {
    const q = t / GOING_SECONDS.ghost;
    return { dy: -Math.round(8 * q), dx: Math.round(10 * q), fade: Math.max(0, (t - HAUNT) / (GOING_SECONDS.ghost - HAUNT)), lit: false, spirit: Math.min(1, t / HAUNT) };
  }
  if (how === "banned") {
    const q = Math.max(0, (t - SNAP) / (GOING_SECONDS.banned - SNAP));
    return { dy: Math.round(90 * q ** 1.6), dx: 0, fade: q, lit: t < SNAP && hash(Math.floor(t * 14), 7) > t / SNAP, spirit: 0 };
  }
  if (how === "removed") {
    const q = Math.max(0, (t - JOLT) / (GOING_SECONDS.removed - JOLT));
    return { dy: t < JOLT ? Math.round(Math.sin(t * 90)) : 0, dx: -Math.round(hidden * q ** 3), fade: 0, lit: true, spirit: 0 };
  }
  return { dy: 0, dx: -Math.round(hidden * (t / GOING_SECONDS.left) ** 2), fade: 0, lit: true, spirit: 0 };
}

/** How long the last heart of a diver going out of the dive flickers, and when their lantern sputters and is out, in seconds. */
const HEART_GONE = 1.2;
const SPUTTER_AT = 0.5;
const LIGHTS_OUT = 1.5;
/**
 * Where a diver who has gone out of a room's dive is, `t` seconds after their turn ended, and whether their lantern
 * still burns. Once the verdict's pause is over they are hauled back `hidden` pixels to the left, out of sight just
 * before the next turn.
 */
function dying(t: number, hidden: number): { dx: number; dy: number; lit: boolean; limp: boolean } {
  const lit = t < SPUTTER_AT || (t < LIGHTS_OUT && hash(Math.floor(t * 14), 11) > (t - SPUTTER_AT) / (LIGHTS_OUT - SPUTTER_AT));
  const sag = Math.round(2 * Math.max(0, Math.min(1, (t - LIGHTS_OUT) / 0.8)));
  // Done a little before the next turn, which the server sends a moment after this page's clock says.
  const q = Math.max(0, Math.min(1, (t - PAUSE_SECONDS) / (DEATH_SECONDS - 0.3)));
  return { dx: -Math.round(hidden * q * q), dy: sag, lit, limp: t >= LIGHTS_OUT };
}

/** A diver turning into a ghost, `amount` of the way (0 to 1). */
function spectral(rows: string[], time: number, amount: number): string[] {
  if (amount <= 0) return rows;
  const shift = Math.floor(time * 3);
  const steps = Math.round(2 * amount);
  return rows.map((row, j) =>
    row.replace(/./g, (char, i: number) => {
      if (char === "." || dither(i + shift, j, 0.35 * amount)) return ".";
      for (let k = 0; k < steps; k++) char = DEEPER[char] ?? char;
      return char;
    }),
  );
}


function faded(rows: string[], fade: number): string[] {
  if (!fade) return rows;
  const steps = Math.min(3, Math.ceil(fade * 4));
  const gone = Math.max(0, fade * 1.6 - 0.6);
  return rows.map((row, j) =>
    row.replace(/./g, (char, i: number) => {
      if (char === "." || dither(i, j, gone)) return ".";
      for (let k = 0; k < steps; k++) char = DEEPER[char] ?? char;
      return char;
    }),
  );
}
/** What a dive in a room adds to the words. */
export type Turn = {
  /** Seconds. */
  air: number;
  yours: boolean;
  /** The answers already given to the prompt. */
  taken: string[];
  refusedTaken: boolean;
  /** Null for one who only watches. */
  ownDepth: number | null;
  /** How many in the room only watch. */
  watching: number;
  watcher: boolean;
  /** In "longest", while the player is in; null otherwise. */
  hearts: number | null;
  bar: number;
  barFull: number;
  /** What the player has typed ahead of their turn, while another diver answers. */
  ahead: string;
  /** The player may be cut off from the room: what they type does not reach it. */
  offline: boolean;
  /**
   * In a swarm: the player's answers to the prompt, whether the answer said briefly was one given again, the name of the
   * diver whose answers are being played back, and how far that has come (see `RoomSwarm.played`).
   */
  swarm?: { mine: SwarmAnswer[]; repeated: boolean; showing: string | null; played: { scored: Scored[]; out: number; started: boolean } | null };
};
const LINE_GAP = 64;
/** How many of the player's latest answers to a swarm's prompt are shown, and the seconds one takes to leave the row. */
const SHOWN_ANSWERS = 5;
const LEAVE_SECONDS = 0.35;
const CARET = ["aaaaa", ".aaa.", "..a.."];
const SPEECH = [".#####.", "#.....#", "#.#.#.#", "#.....#", ".#####.", ".#....."];
/** How long the speech mark is shown after joining a room, and for how much of the end of that it is dim, in seconds. */
const HINT_SECONDS = 5;
const HINT_FADE = 1;
const LONGER = 14;
const STAGGER = 44;

/**
 * In a room before a dive every place along the boat is in view. `across` is how far the camera has moved to the right
 * for that.
 */
export function lobbyPlaces(width: number): { gap: number; across: number } {
  const gap = Math.min(LINE_GAP, Math.floor(width / MAX_PLAYERS));
  const first = Math.round((width - MAX_PLAYERS * gap) / 2 + gap / 2);
  return { gap, across: CHAIN_X + 10 - first };
}

function clip(name: string, width: number): string {
  while (name.length > 1 && measure(FONTS.tiny, name) > width) name = name.slice(0, -1);
  return name;
}
const KELP_COLS = colOf(600);
const TRAVEL_SECONDS = 0.75;

/** One step of easing from `from` towards `to`: a share `rate` of the way, but never less than `least`, nor past it. */
export function approach(from: number, to: number, rate: number, least: number): number {
  const gap = to - from;
  const eased = gap * rate;
  const step = Math.sign(gap) * Math.min(Math.abs(gap), least);
  return from + (Math.abs(eased) > Math.abs(step) ? eased : step);
}

type Lit = { x: number; y: number; r: number; i: number };

function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildRock() {
  const random = seeded(4180);
  const edge = new Int16Array(ROWS); // right edge of the near wall
  const far = new Int16Array(ROWS); // how far the far wall reaches in from the right
  const band = new Int16Array(ROWS); // which stratum each row belongs to
  const bandTop = new Uint8Array(ROWS);
  const bands: [slab: number, offset: number][] = [];

  for (let y = 0, x = 54; y < ROWS; ) {
    x = Math.max(45, Math.min(63, x + Math.round((random() - 0.5) * 11)));
    for (let n = 2 + Math.floor(random() * 8); n > 0 && y < ROWS; n--) edge[y++] = x;
  }
  for (let y = 0; y < ROWS; ) {
    bands.push([9 + Math.floor(random() * 12), Math.floor(random() * 20)]);
    for (let i = 0, height = 2 + Math.floor(random() * 4); i < height && y < ROWS; i++, y++) {
      band[y] = bands.length - 1;
      bandTop[y] = i === 0 ? 1 : 0;
    }
  }
  for (let y = 0, reach = 36, drift = 1; y < ROWS; ) {
    if (random() < 0.18) drift = -drift;
    reach += Math.round((random() - 0.5) * 5) + drift;
    if (random() < 0.12) reach += Math.round((random() - 0.5) * 18);
    if (reach > 58) [reach, drift] = [58, -1];
    if (reach < 14) [reach, drift] = [14, 1];
    for (let n = 2 + Math.floor(random() * 5); n > 0 && y < ROWS; n--) far[y++] = reach;
  }
  return { edge, far, band, bandTop, bands };
}

export class Scene {
  /** The depth on screen, which eases towards the game's real depth. */
  depth = 0;
  ambient = new Ambient();
  /** The map to draw: today's while this is undefined, the sea when it is null. */
  theme: Theme | null | undefined = undefined;
  private camera = 0;
  /** The frame's colours as last drawn before the words over them: the map, its humans and its zombies. */
  world = new Uint8Array(0);
  private rock = buildRock();
  private water = new Uint8Array(0);
  /** The span of words on each screen row last frame, so lines in the water can break behind them. */
  wordsFrom = new Int16Array(0);
  wordsTo = new Int16Array(0);
  private snow: { x: number; y: number; k: number }[] = [];
  private bubbles: { x: number; y: number; size: number; phase: number }[] = [];
  private nextBubble = 0;
  /** How many times each diver of a room, by name, had spoken when last drawn. */
  private spoken = new Map<string, number>();
  /** Whether the diver of a chaos dive has been let go, and the bubbles of that have risen. */
  private freed = false;
  private menuLeft = 0;
  private menuTop = 0;
  /** The screen row the diver hangs at, and the row under the prompt and the air: a panel is set out from these. */
  base = 0;
  hudBottom = 0;
  private hudLeft = 0;
  /** Where the diver is on their way to hang, while `base` moves: -1 before the first frame. */
  private place = -1;
  touch = false;
  /** The screen rows a panel lies over, where it lies over the rock: no zone is named there. */
  hush: [top: number, bottom: number] | null = null;
  /** When each lit lamp was reached, by its index, and how many lamps have been reached since the game began. */
  reached = new Map<number, number>();
  lit = 0;
  /** In a room: the same for each diver's lamps, by name, the depth each diver is shown at, how far the camera has moved to the right, and the diver it stays on. */
  private marks = new Map<string, Map<number, number>>();
  private shown = new Map<string, number>();
  private across = 0;
  private shifted = 0;
  private locked: string | null = null;
  /** The camera's way to the diver it is travelling to: where it set out, and for how long it has been going. */
  private travel: { name: string; depth: number; across: number; time: number } | null = null;
  /** The depth of the diver in focus, as shown: theirs even while the camera is still on its way. */
  private held = 0;
  /** Where each diver of a room is along the boat, as shown. */
  private slots = new Map<string, number>();
  /** Where the crown set out from, by the name of the diver it is flying to. */
  private flights = new Map<string, { x: number; y: number }>();
  /** The divers of the room the player is in, or is about to make or join. */
  crew: Crew[] | null = null;
  /** The player's own suit, out of a room. */
  suit = 0;
  /**
   * The player is in a room and no dive is on. `floor` is the row under the lowest diver, which the dock does not climb
   * over.
   */
  lobby = false;
  /** Discord shows the game in its small floating window, where nothing can be pressed: only what is happening is drawn. */
  glance = false;
  floor = 0;
  /** What each diver of a room last said, and what the player is typing to say (null while they are not). */
  chat: Chat[] = [];
  draft: Draft | null = null;
  /** The letters selected in what the player types (from `selection` in ui.ts): of the draft while there is one, else of the answer. */
  selection: [number, number] | null = null;
  /** Where what the player is typing was drawn, for the field that takes it to be laid over. */
  speaking: { x: number; y: number; w: number; h: number } | null = null;
  /**
   * On a phone in a dive, while the player may talk: the button that opens what they say; and where it was drawn, for
   * the page's own button to be laid over.
   */
  talkButton: "closed" | "open" | null = null;
  talkBox: { x: number; y: number; w: number; h: number } | null = null;
  /** The box behind an open panel's words, out to the right edge of the screen (see `draw`). */
  shade: { left: number; top: number; bottom: number } | null = null;
  /** Where each diver of a room stands on the frame, by name, as last drawn, and the one whose control has the focus. */
  places = new Map<string, { x: number; y: number; w: number; h: number }>();
  chosen: string | null = null;
  /** Where each diver's name stands on the frame, as last drawn, for the host to press in a dive. */
  private names = new Map<string, { x: number; y: number; w: number; h: number }>();
  /** How far the room's places are spread out, from 0 (as in a dive) to 1 (all in view), and the panel's box as shown. */
  private spread = 0;
  private gap = LINE_GAP;
  private shaded: { left: number; top: number; bottom: number } | null = null;
  turn: Turn | null = null;
  /** Seconds since the frame before, for what moves while the words are drawn. */
  private dt = 0;
  /**
   * The player's latest answers to a swarm's prompt as they stand on their row, by "round:index": where each is, eased
   * towards its place, when it came, and when it began to leave the row, pushed out by newer ones.
   */
  private row = new Map<string, { x: number; word: string; right: boolean; came: number; left?: number }>();
  /** How deep the dive alone scored, while the humans run on past it to the escape; past it, the readout stops. */
  private scored = Infinity;
  /** On a map, how the dive's end is going, from its last verdict until a new dive. */
  private escaping: Escape | null = null;
  /** On a map, how many rows above the way in the camera's floor is, eased towards the floor of the human in focus. */
  rise = 0;
  /** On a map, the gates the humans have come to, by the run of the map they are in and their section: when, and where it was. */
  private gates = new Map<string, { at: number; trigger: number }>();
  /** The map viewer's (`/dev/maps`) own gates, which it moves itself: given, the scene sets off none of its own. */
  gatesShown: GateState | null = null;
  /** The middle of the diver in focus, on the frame, as last drawn. */
  focus = { x: 0, y: 0 };
  /** How starved of air the diver is, from 0 (fine) to 1 (out). */
  panic = 0;
  /**
   * What a round on a map sounds like, for the sound to hear: counts that only go up, of the humans' footfalls, the
   * foremost zombie's, shots and lasers fired, zombies shot dead and gates set off; how many zombies are walking, how far
   * the bunker's floor door has shut, and whether this is a map at all. `ground` is what the floor under the humans is
   * made of, `rot` under the foremost walking zombie.
   */
  noise: { map: boolean; steps: number; shuffles: number; walkers: number; shots: number; lasers: number; kills: number; infections: number; gates: number; door: number; ground: Surface; rot: Surface } = {
    map: false, steps: 0, shuffles: 0, walkers: 0, shots: 0, lasers: 0, kills: 0, infections: 0, gates: 0, door: 0, ground: "metal", rot: "metal",
  };
  /** Columns the humans have walked, the foremost walking zombie's last footfall, each shooter's last shot, and the zombies heard shot dead. */
  private walkedFar = 0;
  private shuffle: { seed: number; step: number } | null = null;
  private shotAt = new Map<number, number>();
  private killed = new Set<string>();
  /** Those of the crowd heard turning (`noise.infections`), while they are still seen as zombies. */
  private screamed = new Set<string>();

  /** For the player whose air it is, not for those who watch. */
  get alarm(): number {
    return !this.turn || this.turn.yours ? this.panic : 0;
  }
  pulse = 0;

  /** Draw one frame and return the soft lights to lay over it. While a panel is open (`covered`), the words it takes the place of are left out. */
  draw(frame: Frame, game: Game, menu: Menu, dt: number, time: number, covered: boolean): Light[] {
    this.dt = dt;
    const { width: W, height: H } = frame;
    const crew = this.crew;
    /** The day's map, or null for the sea. On a map the players are humans on its floor, with flashlights; in the sea, divers on lines. */
    const theme = this.theme === undefined ? todaysTheme() : this.theme;
    const places = lobbyPlaces(W);
    // At the end of a room's dive every diver is hauled up in view, spread along the boat as before it.
    const everyPlace = this.lobby || !!crew?.some((diver) => diver.hauled);
    this.spread = approach(this.spread, everyPlace ? 1 : 0, 1 - Math.exp(-dt * 5), 2 * dt);
    this.gap = LINE_GAP + (places.gap - LINE_GAP) * this.spread;
    const wide = W >= 300;
    // On a map the player stands further on, the other humans behind them, and the map reaches the left edge.
    const diverX = theme ? (wide ? MAP_DIVER_X : Math.round(W * 0.58)) : DIVER_X;
    const startCol = theme ? -diverX - 24 : START_COL;
    let diving: boolean;
    if (crew || !theme || (game.phase !== "ascent" && game.phase !== "done")) this.escaping = null;
    if (!theme) this.gates.clear();
    const loop = theme ? theme.section * theme.sections : 1;
    /**
     * How far a gate has gone, from 0 to 1. At the end of a dive they are all open, and the bunker's floor door slides
     * shut once the humans have held its ramp a while, if enough of them are left to hold it.
     */
    const bunkerShut = () => (this.escaping && humansWon(game) ? Math.min(1, Math.max(0, (this.escaping.hold - BUNKER_WAIT) / BUNKER_SHUT)) : 0);
    const gateState: GateState = (run, section) => {
      if (!theme) return 0;
      if (this.gatesShown) return this.gatesShown(run, section);
      if (this.escaping && section === Math.floor(theme.ramp.from / theme.section)) return bunkerShut();
      if (this.escaping) return 1;
      const gate = theme.gates.find((one) => one.section === section);
      const at = gate && this.gates.get(`${run}:${section}`)?.at;
      return gate && at !== undefined ? Math.min(1, Math.max(0, (time - at - gate.wait) / gate.open)) : 0;
    };
    /** Where a human's middle, from the way in, may go from `from` towards `to`: gates are set off as they are come to, and hold them back till done. */
    const keep = (from: number, to: number): number => {
      if (!theme || to <= from) return to;
      for (let run = Math.max(0, Math.floor(from / loop)); run <= Math.floor(to / loop); run++) {
        for (const gate of theme.gates) {
          const [trigger, stop] = [run * loop + gate.trigger, run * loop + gate.stop];
          const key = `${run}:${gate.section}`;
          if (to >= trigger && !this.gates.has(key)) {
            this.gates.set(key, { at: time, trigger });
            if (!this.gatesShown) this.noise.gates++;
            // The map says what the gate is doing, and someone tells the others to wait for it.
            if (!crew && !this.gatesShown) {
              mapSays(game.chat, t().chat.maps[theme.id].gates[theme.gates.indexOf(gate)] ?? "");
              someoneSays(game.chat, game.crowd, "human", t().chat.door);
            }
          }
          if (from <= stop && to > stop && gateState(run, gate.section) < 1) return stop;
        }
      }
      return to;
    };
    const middle = (depth: number) => colOf(depth) + 10 - startCol;
    const keepDepth = (from: number, to: number) => {
      const want = middle(to);
      const got = keep(middle(from), want);
      return got < want ? depthAt(got - 10 + startCol) : to;
    };
    if (crew) diving = this.follow(crew, dt, theme ? keepDepth : undefined);
    else {
      this.shown.clear();
      this.marks.clear();
      this.slots.clear();
      this.locked = null;
      this.travel = null;
      this.across = 0;
      const gap = game.depth - this.depth;
      if (theme && game.phase === "ascent") {
        // On a map a dive ends as a ZE round does: the humans run on to the ramp and hold it, and are not taken back.
        this.escaping = escape(theme, colOf(game.depth), startCol, game.phaseTime);
        this.depth = depthAt(this.escaping.camera);
      } else if (theme && game.phase === "done") {
        // The end screen comes over the ramp, where the humans hold it.
      } else if (theme && game.phase === "title") {
        // A new dive starts at the way in at once.
        this.depth = 0;
      } else if (game.phase === "ascent") {
        const t = Math.min(1, game.phaseTime / ascentSeconds(game.depth));
        this.depth = game.depth * (1 - t * t * (3 - 2 * t));
      } else if (game.phase === "done") {
        this.depth = 0;
      } else {
        // Ease towards the real depth, but never slower than 25 m/s, so the dive actually arrives; faster as a swarm's
        // answers are played back, to keep up with them as they come out. On a map a gate not yet done holds it back.
        const was = this.depth;
        this.depth = approach(this.depth, game.depth, 1 - Math.exp(-dt * (game.swarm?.played ? 7 : 1.6)), 25 * dt);
        if (theme) this.depth = keepDepth(was, this.depth);
      }
      diving = Math.abs(gap) > 4;
    }
    // What is shown is what was scored, not how far the humans ran on to the escape.
    this.scored = game.phase === "ascent" || game.phase === "done" ? game.depth : Infinity;
    const camera = colOf(this.depth);
    const scroll = camera - this.camera;
    this.camera = camera;
    // On a map what the camera moves the humans walked: a walk cycle is 6 frames of `STEP` columns, two feet down; a cut is no walk.
    this.noise.map = !!theme;
    if (theme && Math.abs(scroll) <= 40) this.walkedFar += Math.abs(scroll);
    this.noise.steps = Math.floor(this.walkedFar / FOOTFALL);
    if (theme) this.noise.ground = surfaceAt(theme, camera + 10 - startCol);
    if (theme && !this.escaping) {
      // A gate is set off again once every human is back before it, as at the start of a new dive.
      const furthest = Math.max(middle(this.depth), ...(crew ?? []).map((diver) => middle(this.shown.get(diver.name) ?? 0)));
      for (const [key, gate] of this.gates) if (furthest < gate.trigger) this.gates.delete(key);
    }
    // On a map the camera goes up and down with the floor under the human in focus, up the ramp at the end too.
    const up = theme ? riseAt(theme, camera + 10 - startCol, gateState) : 0;
    this.rise = Math.abs(scroll) > 300 || game.phase === "title" ? up : approach(this.rise, up, 1 - Math.exp(-dt * 5), 40 * dt);
    const rise = Math.round(this.rise);
    // In a glance the diver stands at the right, out of the words' way; in a room every place stays in view.
    const aside = this.glance ? W - GLANCE_LINE - diverX : 0;
    const across = Math.round(this.across - aside + (places.across - this.across + aside) * this.spread);
    const sideways = across - this.shifted;
    this.shifted = across;
    const asked = !wide && !this.glance && (game.phase === "ask" || game.phase === "verdict") && !!game.prompts[game.round];
    // In a room the divers stand a little higher, to leave room between them and the dock.
    const goal = asked ? Math.min(Math.max(H * 0.36, this.hudBottom + 12), H - 76) : H * (this.lobby ? (wide ? 0.28 : 0.2) : 0.36);
    this.place = this.place < 0 ? goal : approach(this.place, goal, 1 - Math.exp(-dt * 6), 20 * dt);
    const base = (this.base = Math.round(this.place)); // screen row of the top of the diver in focus
    const colAt = (x: number) => camera + x - diverX + across;
    const screenX = (col: number) => col - camera + diverX - across;
    // At the end on a map the humans go up the ramp into the bunker, and once up turn to face the way they came.
    const ending = theme && !crew ? this.escaping : null;
    /** On a map, how many rows under the camera's floor the floor is at a column of the frame: up stairs it is above it. */
    const ground = (x: number) => {
      if (!theme) return 0;
      const along = colAt(x) - startCol;
      return rise - riseAt(theme, along, gateState);
    };
    /** The same under a human or zombie whose left edge is at `left`: what is under their middle. */
    const sink = (left: number) => ground(left + 10);
    const turned = !!ending && ending.hold > 0;
    // If too few are left, the zombies come up the ramp: whoever is left of the foremost has turned.
    const fell = !!ending && !humansWon(game);
    // The floor door's leading edge, as it slides from the top of the ramp back over the opening: the zombies are shoved before it.
    const shut = ending ? bunkerShut() : 0;
    // Seconds since the nuke went off, once the humans hold the bunker; on the end screen it is long over.
    const nuked = ending && humansWon(game) ? (game.phase === "done" ? Infinity : ending.hold - NUKE_AT) : -Infinity;
    const door = ending && shut > 0 ? screenX(ending.top - Math.round((theme!.ramp.run - theme!.ramp.under) * shut)) : Infinity;
    // Under the white the zombies are gone.
    const horde = ending && nuked < 0.3 ? this.horde(ending, screenX(ending.top), screenX(ending.top + theme!.ramp.to - theme!.ramp.from - theme!.ramp.run), door, fell, time) : [];
    const overrun = fell && horde.length ? Math.max(...horde.map((one) => one.x)) + 8 : -Infinity;
    // The humans shoot down the ramp till the door is shut over it.
    const shooting = turned && !fell && shut < 1;
    // The ramp has fallen once the zombies are over its top.
    this.overrun = overrun > (ending ? screenX(ending.top) : Infinity);
    // Before the end, the zombies come after the humans as the air runs out; a right answer gets the humans away.
    const chase = theme && !crew && !ending && !this.lobby && (game.phase === "ask" || game.phase === "verdict") && game.prompts[game.round] ? this.chaseState(game, colAt(this.rear), colAt(-30), this.prey(game.crowd, (dx) => colAt(diverX + dx)), dt) : null;
    this.pursuit = chase ? pursue(this.pursuit, chase) : null;
    if (!this.pursuit) this.joined.clear();
    // Whoever a zombie has reached turns there and then, infected by it.
    for (const { victim, by } of this.pursuit?.bites ?? []) bite(game.crowd, victim, by);
    const chasers: Attacker[] = [];
    for (const one of chase ? this.pursuit!.chasers : []) {
      const fade = deathFade(one, chase!.t, chase!.phase);
      const x = Math.round(screenX(one.col));
      if (fade >= 1 || x < -24 || x > W) continue;
      chasers.push({ x, kind: one.kind, seed: one.seed, walked: one.moving ? one.walked : null, fade, lift: liftOf(one) });
    }
    // The hindmost humans shoot at those in sight, which only makes them flinch as they come on.
    const targets = chasers.filter((one) => !one.fade && one.x > -12);
    const fighting = targets.length > 0;
    this.listen(chasers, horde, shut, chase ? this.pursuit!.round : null, (x) => (theme ? surfaceAt(theme, colAt(x) + 10 - startCol) : "metal"));
    for (const one of targets) one.x -= Math.round(3 * Math.abs(Math.sin(time * 7 + one.seed * 1.9)));
    /** The way in, where every line starts: what is hauled back goes out of sight through it. */
    const gate = screenX(startCol);
    // In a room the lines are longer, and on a narrow screen every other diver hangs lower still, so that names have room.
    // A glance has no panel under the divers but may be too short for the full drop: the lower divers hang as low as fits.
    // 61: in a glance 95 rows tall, it brings the lower divers' places down to the foot of the frame.
    const drop = this.glance ? Math.min(STAGGER, H - 61) : STAGGER;
    const staggered = (slot: number) => Math.round(this.spread * (LONGER + (wide ? 0 : (drop * (1 - Math.cos(Math.PI * slot))) / 2)));
    // In a room's dive the divers go along the same way, in lanes a little apart, the lanes behind higher up.
    const lane = (slot: number) => Math.round((1 - this.spread) * LANE * (Math.round(slot) % LANES));
    const floorY = Math.round(base + FEET + this.spread * (LONGER + (wide ? 0 : drop)));

    if (!crew && game.lamps.length === 0 && this.reached.size > 0) {
      this.reached.clear();
      this.ambient.clear();
    }
    /** The lamps of a line that are in view, hanging under it behind where each was lit. A lit one shows once its diver has come to it. */
    const hang = (marks: Map<number, number>, list: Lamp[], depth: number, x: number, rope: number) => {
      if (!list.length) marks.clear();
      return list.flatMap((lamp, i) => {
        if (lamp.lit && !marks.has(i) && depth >= lamp.depth - 2) {
          marks.set(i, time);
          this.lit++;
        }
        const reachedAt = marks.get(i);
        if (lamp.lit && reachedAt === undefined) return [];
        const stacked = list.slice(0, i).filter((other) => other.depth === lamp.depth).length;
        const at = x + colOf(lamp.depth) - colOf(depth) - 7 - stacked * 7;
        if (at < -70 || at > W + 70) return [];
        const newer = list.slice(i + 1).filter((other) => other.lit).length;
        const flare = Math.max(0, 1 - (time - (reachedAt ?? 0)) / 0.9);
        // On a map a prompt's trigger is left on the wall where it was pressed, at the height of a hand.
        return [{ lit: lamp.lit, rarity: lamp.rarity, x: at, y: theme ? rope + 2 + FEET - 16 + ground(at + 2) : rope + 3, rope, glow: Math.max(0.34, 0.78 - 0.11 * newer) * (1 + flare) }];
      });
    };

    // A chaos diver whose air ran out has a dead lantern.
    const members: Crew[] = crew?.map((diver) => ({ ...diver, slot: this.slots.get(diver.name) ?? diver.slot })) ?? [
      { slot: 0, suit: this.suit, name: "", lit: game.phase !== "lost", focus: true, depth: game.depth, lamps: game.lamps, leader: leads(game) },
    ];
    // In a dive a diver is as far along as they have gone; in a room before one, each has a place along the way in.
    const lineX = (slot: number, depth: number) => Math.round(screenX(colOf(depth)) + slot * this.gap * this.spread);
    const lines = members.map((diver) => {
      const depth = crew ? this.shown.get(diver.name)! : this.depth;
      const settled = diver.focus ? !diving : Math.abs(diver.depth - depth) <= 4;
      const start = lineX(diver.slot, depth);
      // Hauled back, a diver is out of sight once they are through the way in.
      const hidden = start + 22 - gate;
      const death = diver.dying !== undefined ? dying(diver.dying, hidden) : null;
      // A human stands on the floor, moving as their idle does: only a diver bobs.
      const bob = !theme && settled && !death?.limp ? Math.round(Math.sin(time * 1.3 + diver.slot * 2)) : 0;
      const rest = base + staggered(diver.slot) - lane(diver.slot);
      const away = diver.going ? going(diver.going, hidden) : null;
      const x = start + (away?.dx ?? 0) + (death?.dx ?? 0);
      const marks = crew ? (this.marks.get(diver.name) ?? this.marks.set(diver.name, new Map()).get(diver.name)!) : this.reached;
      const y = rest + bob - held(game) + (away?.dy ?? 0) + (death?.dy ?? 0) + sink(x);
      // One hauled back out takes their lantern with them.
      const lit = diver.lit && (!death || death.lit) && (!away || (away.lit && x + 16 > gate));
      // The line runs over their head, along the way.
      const rope = rest - 2;
      // On a map, the human they are: their frame now, where its top is, and the hand their flashlight is in.
      // On their way along a map they walk, a step for every couple of columns; stopped, they play their idle.
      const walking = theme && !settled && !death && !away;
      const idle = walking ? humanWalk(diver.suit, colOf(depth) + diver.slot * 3) : humanRows(diver.suit, time, diver.slot, !!death?.limp || !lit);
      const rows = turned ? mirror(idle) : idle;
      const stood = standing(diver.suit, x, y + FEET, rows);
      const { top } = stood;
      const hand = turned ? { x: 2 * x + rows[0]!.length - 4 - stood.hand.x, y: stood.hand.y } : stood.hand;
      return { ...diver, x, y, bob, depth, lit, rope, rows, top, hand, fade: away?.fade ?? 0, spirit: away?.spirit ?? 0, leader: diver.leader ?? isLeader(diver.lamps ?? []), lamps: hang(marks, diver.lamps ?? [], depth, x, rope) };
    });
    const lamps = lines.flatMap((line) => line.lamps);
    // Without the bob, or the top of the dock would bob with the divers.
    this.floor = Math.max(0, ...lines.map((line) => line.y - line.bob + 34));
    const lead = lines.find((line) => line.focus);
    if (lead) this.focus = { x: lead.x + 10, y: lead.y + 12 };
    const sub = vessel(game);

    // A swarm's air running out only means time is up, so the alarm stops with it.
    const timeUp = (game.swarm || this.turn?.swarm) && game.air <= 0;
    const starved = game.phase === "ask" && !timeUp ? Math.max(0, 1 - game.air / (this.full(game) / 3)) : 0;
    this.panic += (starved - this.panic) * Math.min(1, dt * 5);
    this.pulse += dt * (1.2 + this.panic * 1.6) * Math.PI * 2;
    const beat = Math.max(0, Math.sin(this.pulse)) ** 2;
    const sputter = 1 - this.panic * (0.45 + 0.3 * Math.max(0, Math.sin(time * 31) * Math.sin(time * 7.7)));

    // Only the diver in focus is short of air: theirs is the lantern that sputters.
    const lanterns = lines.filter((line) => line.lit).map((line) => ({ x: line.x + 18.5, y: line.y + 19.5, fade: line.focus ? 1 - 0.3 * this.panic : 1, sputter: line.focus ? sputter : 1 }));
    const warm: Lit[] = lanterns.map(({ x, y, fade }) => ({ x, y, r: 62 * fade, i: 1 }));
    for (const lamp of lamps) if (lamp.lit) warm.push({ x: lamp.x + 2.5, y: lamp.y + 2.5, r: 30 + lamp.glow * 14, i: Math.min(0.95, lamp.glow) });

    const flicker = 0.95 + 0.05 * Math.sin(time * 9) * Math.sin(time * 5.3);
    const lights: Light[] = theme
      ? lines.filter((line) => line.lit).flatMap((line) => {
          const power = (line.focus ? sputter : 1) * flicker * (1 - line.fade);
          if (!turned) return beam(line.hand.x + 4, line.hand.y, power);
          const lens = line.hand.x - 1;
          return beam(lens, line.hand.y, power).map((one) => ({ ...one, x: 2 * lens - one.x }));
        })
      : lanterns.flatMap(({ x, y, fade, sputter }): Light[] => [
          { x, y, radius: 74 * fade, rgb: [255, 150, 60], strength: 0.62 * flicker * sputter },
          { x, y, radius: 22, rgb: [255, 220, 150], strength: 0.45 * flicker * sputter },
        ]);
    for (const lamp of lamps) {
      if (lamp.lit) lights.push({ x: lamp.x + 2.5, y: lamp.y + 3, radius: 16 + lamp.glow * 20, rgb: triggerLight(lamp.rarity), strength: 0.12 + lamp.glow * 0.4 });
    }
    if (this.alarm > 0.01) {
      const strength = this.alarm * (0.3 + 0.9 * beat);
      const radius = Math.min(W, H) * 0.9;
      const edges = [[W / 2, -radius / 6], [W / 2, H + radius / 6]];
      if (W > H) edges.push([W + radius / 6, H / 2]);
      for (const [x, y] of edges) lights.push({ x: x!, y: y!, radius, rgb: [210, 40, 70], strength });
    }
    const blink = Math.floor(time * 3) % 2 === 0;
    const sunk = (name: "x" | "X", rows: string[], left: number, top: number, fade = 0) =>
      rows.flatMap((row, j) => [...row].flatMap((char, i) => (char === name && fade < 0.85 ? [{ x: left + i + 0.5, y: top + j + 0.5, radius: 20, rgb: [210, 40, 70] as Light["rgb"], strength: 0.55 * (1 - fade) }] : [])));
    const subs = sub ? lines.map((line) => ({ x: line.x - 16 + sub.dx, y: line.rope + 2 - 19 - CLAMPED + sub.dy + (sub.dx ? 0 : Math.round(Math.sin(time * 1.3 + line.slot * 2))) })) : [];
    if (sub) for (const at of subs) lights.push(...sunk(blink ? "x" : "X", SUB, at.x, at.y, sub.fade));
    if (game.chaos && !sub && Math.floor(time * 1.2) % 2 === 0) for (const line of lines) lights.push(...sunk("X", BUOY, gate - 2, line.rope - 3));
    for (const line of lines) {
      if (!alarmed(line)) continue;
      const at = theme ? { x: line.hand.x + 3.5, y: line.hand.y + 0.5 } : { x: line.x + 18.5, y: line.y + 19.5 };
      lights.push({ ...at, radius: 30, rgb: [210, 40, 70], strength: 0.6 });
    }

    const light = (list: Lit[], x: number, y: number) => {
      let value = 0;
      for (const l of list) {
        const d = Math.hypot(x - l.x, y - l.y);
        if (d < l.r) value += l.i * (1 - d / l.r) ** 2;
      }
      return value;
    };
    const rockLight = (x: number, y: number) => {
      let value = 0;
      for (const l of warm) {
        const big = l.i >= 1;
        const r = big ? 72 : 34 + l.i * 9;
        const d = Math.hypot(x - l.x, (y - l.y) * (big ? 1 : 1.2));
        if (d < r) value += (big ? 0.8 : l.i * 1.1) * (1 - d / r) ** 1.5;
      }
      return value;
    };

    frame.clear();
    if (this.water.length !== H) {
      this.water = new Uint8Array(H);
      this.wordsFrom = new Int16Array(H).fill(W);
      this.wordsTo = new Int16Array(H).fill(-1);
    }
    const behindWords = (x: number, y: number) => x >= this.wordsFrom[y]! && x <= this.wordsTo[y]!;
    const water = this.water;
    /** The colours of the water this far along, and how far it has gone from the one to the other. */
    const tone = (col: number): [number, number, number] => {
      const depth = depthAt(col);
      return col < startCol ? [1, 1, 0]
        : depth < 200 ? [4, 3, depth / 200]
        : depth < 1000 ? [3, 2, (depth - 200) / 800]
        : depth < 3965 ? [2, 2, 0]
        : depth < 4000 ? [2, 1, (depth - 3965) / 35]
        : depth < 6000 ? [1, 1, 0]
        : depth < 8500 ? [1, 0, (depth - 6000) / 2500]
        : [0, 0, 0];
    };
    // The day's map, when there is one, stands where the sea and its rock otherwise are: none of the sea is drawn.
    if (theme) drawBackdrop(frame, theme, (x) => colAt(x) - startCol, floorY, behindWords, rise, gateState);
    // The floor, drawn later, covers the water under its top.
    else for (let x = 0; x < W; x++) {
      const col = colAt(x);
      const [from, to, mix] = tone(col);
      for (let y = 0; y < Math.min(H, floorY + 3); y++) {
        if (col < startCol) frame.put(x, y, hash(col, y) < 0.003 ? 6 : 1);
        else if (col === startCol && !behindWords(x, y)) frame.put(x, y, (y + Math.floor(time * 3)) % 9 < 5 ? 6 : 5);
        else frame.put(x, y, mix > 0 && dither(col, y, mix) ? to : from);
      }
    }
    {
      // What lives in the water takes its colour from the water where the diver in focus is.
      const [from, to, mix] = tone(colAt(diverX));
      water.fill(mix > 0.5 ? to : from);
    }

    if (!theme && !game.chaos && gate > -10 && gate < W + 10) {
      // The way in: a bulkhead, through which those hauled back go out of sight.
      frame.block = 224;
      for (let y = 0; y < floorY; y++) for (let i = 1; i <= 6; i++) frame.put(gate - i, y, i === 1 ? 3 : 0);
      frame.block = -1;
    }

    // The roof over the way, as low in places as the far wall once stood near.
    if (!theme) for (let x = 0; x < W; x++) {
      const col = colAt(x);
      if (col <= startCol) continue;
      const [from] = tone(col);
      const reach = Math.round(this.rock.far[rockAt(col)]! / 3);
      for (let y = 0; y < reach; y++) frame.put(x, y, Math.max(0, from - 1));
    }

    if (!theme) for (let cx = Math.floor(colAt(0) / 24); cx <= Math.floor(colAt(W) / 24); cx++) {
      if (depthAt(cx * 24) < 800) continue;
      for (let cy = 0; cy * 24 < floorY; cy++) {
        const chance = hash(cx * 7 + 3, cy);
        const out = hash(cx + Math.floor(time * 0.7) * 31, cy) < 0.15;
        if (chance > 0.3 || out) continue;
        const col = cx * 24 + Math.floor(hash(cx, cy * 3 + 1) * 24);
        const y = cy * 24 + Math.floor(hash(cx * 5, cy) * 24);
        if (y < floorY) frame.put(screenX(col), y, chance < 0.15 ? 8 : 17);
      }
    }

    this.ambient.chaos = game.chaos;
    // The giant anglerfish comes only for one who is diving, never for one who watches a room's dive.
    const watching = !!this.turn?.watcher;
    this.ambient.diving = (game.phase === "ask" || game.phase === "verdict") && !watching;
    this.ambient.focus = this.focus;
    // Back on the title screen, or once the player only watches, the giant anglerfish of a dive that was left is gone.
    if (game.phase === "title" || watching) this.ambient.creatures = this.ambient.creatures.filter((creature) => creature.kind !== "leviathan");
    this.ambient.update(dt, this.depth, scroll + sideways, W, H, 0);
    // A map has none of the sea's creatures.
    frame.hushed = behindWords;
    if (!theme) this.ambient.draw(frame, water, time, lights, behindWords);
    frame.hushed = null;

    const flakes = Math.round((W * H) / 250);
    while (this.snow.length < flakes) this.snow.push({ x: Math.random() * W, y: Math.random() * H, k: Math.random() });
    this.snow.length = flakes;
    if (!theme) for (const flake of this.snow) {
      flake.y = (((flake.y + (2 + flake.k * 4) * dt) % H) + H) % H;
      flake.x = (((flake.x + Math.sin(time * 0.4 + flake.k * 20) * dt * 1.5 - (scroll + sideways) * (0.7 + 0.3 * flake.k)) % W) + W) % W;
      const x = Math.floor(flake.x);
      const y = Math.floor(flake.y);
      if (colAt(x) <= startCol || y >= floorY) continue;
      const w = light(warm, x, y);
      const tint = w > 0.42 ? 16 : w > 0.2 ? 15 : w > 0.08 ? 14 : w > 0.03 ? 13 : 0;
      frame.put(x, y, tint || (flake.k < 0.22 ? 4 : 3));
    }

    // Where each zone of the sea begins; on a map, where each of its places does, after the first, every time they come round.
    // At the ramp none are named: how far they are is past what was scored.
    const boundaries = ending
      ? []
      : theme
      ? Array.from({ length: Math.floor((colAt(W) - startCol) / theme.section) - Math.max(1, Math.floor((colAt(-60) - startCol) / theme.section)) + 1 }, (_, k) => {
          const n = Math.max(1, Math.floor((colAt(-60) - startCol) / theme.section)) + k;
          const col = startCol + n * theme.section;
          return { from: depthAt(col), name: t().dive.places[theme.id][n % theme.sections]!, x: screenX(col) };
        })
      : ZONES.map((from, i) => ({ from, name: t().dive.zones[i]!.short, x: screenX(colOf(from)) })).slice(1);

    // The sea behind an open panel's words darkens towards them around their box, so the two meet without an edge.
    const box = this.shade;
    const ease = (from: number, to: number) => approach(from, to, 1 - Math.exp(-dt * 12), 60 * dt);
    const shaded = (this.shaded = box && this.shaded ? { left: ease(this.shaded.left, box.left), top: ease(this.shaded.top, box.top), bottom: ease(this.shaded.bottom, box.bottom) } : box);
    if (box && shaded) {
      const smooth = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
      const above = SOFT_EDGE;
      const from = Math.max(0, Math.round(Math.min(box.top, shaded.top - above)));
      const to = Math.min(H, Math.max(box.bottom, shaded.bottom + SOFT_EDGE));
      for (let y = from; y < to; y++) {
        const down = y >= shaded.top ? (shaded.bottom + SOFT_EDGE - y) / SOFT_EDGE : above > 0 ? (y - shaded.top + above) / above : 0;
        for (let x = Math.max(0, Math.round(Math.min(box.left, shaded.left - SOFT_EDGE))); x < W; x++) {
          const inside = x >= box.left && y >= box.top && y < box.bottom;
          const k = inside ? 2 : 2 * smooth(down) * smooth((x - shaded.left + SOFT_EDGE) / SOFT_EDGE);
          const steps = Math.floor(k) + (dither(x, y, k - Math.floor(k)) ? 1 : 0);
          const color = frame.color[y * W + x]!;
          if (steps && color >= 2 && color <= 5) frame.put(x, y, Math.max(1, color - steps));
        }
      }
    }

    // The floor, in strata that run down from it, stepping up or down a little where one stratum meets the next.
    const step = (col: number) => Math.round((this.rock.edge[rockAt(col)]! - 54) / 6);
    frame.block = 224;
    if (!theme) for (let x = 0; x < W; x++) {
      const col = colAt(x);
      const r = rockAt(col);
      const top = floorY + step(col);
      const band = this.rock.band[r]!;
      const [slab, offset] = this.rock.bands[band]!;
      const lean = hash(band, -999);
      for (let y = Math.max(0, top); y < H; y++) {
        const grain = hash(band, Math.floor((y - floorY + offset) / slab));
        const crack = (this.rock.bandTop[r] === 1 && grain > 0.3) || ((y - floorY + offset) % slab === 0 && grain > 0.55);
        const lit = rockLight(x, y - (lean - 0.5) * 9) + (lean - 0.5) * 0.05 + (grain - 0.5) * 0.03;
        const rim = y === top;
        let level = lit > 0.29 ? 3 : lit > 0.165 ? 2 : lit > 0.085 ? 1 : 0;
        if (crack && !rim) level = Math.max(0, level - 1);
        frame.put(x, y, rim ? (lit > 0.3 ? 15 : lit > 0.17 ? 14 : lit > 0.08 ? 13 : 3) : [0, 1, 12, 13][level]!);
      }
    }

    frame.block = -1;
    if (!theme) for (let x = 0; x < W; x++) {
      const col = colAt(x);
      if (col < 1 || col > KELP_COLS) continue;
      // Only a step, where the floor rises, holds anything.
      if (step(col) >= step(col - 1)) continue;
      const deep = col / KELP_COLS;
      const top = floorY + step(col);
      for (const [k, dx] of [0, 2].entries()) {
        const chance = hash(col, k * 31 + 5);
        if (chance > (k ? 0.35 : 0.8) - 0.4 * deep) continue;
        const kelp = deep < 0.45 && chance < 0.5;
        const tall = kelp ? Math.round((12 + 24 * hash(col, k + 9)) * (1 - deep)) : 3 + Math.floor(4 * hash(col, k + 17));
        const sway = Math.sin(time * 0.8 + col * 0.9 + k * 2);
        for (let h = 1; h <= tall; h++) {
          const up = h / tall;
          const px = Math.round(x + dx + sway * (kelp ? 2.5 : 1) * up ** 1.5);
          const py = top - h;
          if (py < 0 || colAt(px) <= startCol || behindWords(px, py)) continue;
          const lit = rockLight(px, py);
          frame.put(px, py, lit > 0.29 && up > 0.6 ? 21 : lit > 0.12 ? 20 : 19);
          if (kelp && h % 5 === 3 && h < tall - 1) frame.put(px + (h % 10 === 3 ? 1 : -1), py - 1, lit > 0.12 ? 20 : 19);
        }
      }
    }

    // Where a zone begins, a post on the floor and its name under it. In a glance the depth in the corner says as much.
    for (const zone of this.glance ? [] : boundaries) {
      // On a map, the floor where the place begins.
      const floorAt = floorY + ground(zone.x);
      const top = floorAt + 5;
      const named = Math.max(measure(FONTS.tiny, zone.name), measure(FONTS.tiny, formatMeters(zone.from)));
      if (zone.x + 2 + named < 0 || zone.x > W) continue;
      if (this.hush && top + 14 > this.hush[0] && top < this.hush[1]) continue;
      // A name the bottom edge would cut is not drawn.
      if (top + 14 > H) continue;
      // Nor is one drawn where words stood last frame.
      let crowded = false;
      for (let y = top; y < top + 14; y++) crowded ||= this.wordsFrom[y]! <= zone.x + 2 + named && this.wordsTo[y]! >= zone.x;
      if (crowded) continue;
      for (let y = Math.max(0, floorAt - 4); y < top + 14; y++) frame.put(zone.x, y, y < floorAt ? 6 : 5);
      drawText(frame, FONTS.tiny, zone.name, zone.x + 3, top, 6);
      drawText(frame, FONTS.tiny, formatMeters(zone.from), zone.x + 3, top + 8, 5);
    }

    // Each line runs from the way in, over its diver's head and on along the way. Before a dive, in a room, each diver
    // hangs from a short bar of their own. A human on a map has no line.
    frame.block = 166;
    const short = this.spread > 0.5;
    for (const line of lines) {
      const y = line.rope;
      if (theme || y < 0 || y >= H) continue;
      const snapped = line.going?.how === "banned" && line.going.t >= SNAP;
      const from = Math.max(0, short ? line.x - 6 : snapped ? line.x + 12 : gate);
      const to = Math.min(W, short ? line.x + 28 : W);
      for (let x = from; x < to; x++) {
        if (behindWords(x, y)) continue;
        let near = 99;
        for (const l of warm) if (Math.abs(l.y - y) < 30) near = Math.min(near, Math.abs(x - l.x) / (l.i < 1 ? l.i * 0.9 + 0.2 : 2.2));
        const col = colAt(x);
        const link = ((col % 3) + 3) % 3 !== 2;
        let color = link ? 5 : 3;
        if (near < 3) color = link ? 15 : 14;
        else if (near < 7) color = link ? 14 : 13;
        else if (near < 11) color = link ? 13 : 12;
        else if (x > line.x + 29) color = link ? ((x - line.x - 29) / Math.max(1, W - line.x - 29) > 0.5 ? 3 : 4) : 2;
        frame.put(x, y, color);
      }
    }
    if (this.lobby && !theme) {
      for (let slot = 0; slot < MAX_PLAYERS; slot++) {
        if (members.some((diver) => Math.round(diver.slot) === slot)) continue;
        const x = lineX(slot, 0);
        const rope = base + staggered(slot) - 2;
        for (let i = -6; i < 28; i += 2) frame.put(x + i, rope, 5);
        frame.put(x + 8, rope + 1, 6);
        frame.put(x + 8, rope + 2, 6);
        frame.put(x + 9, rope + 3, 6);
        frame.put(x + 10, rope + 2, 6);
      }
    }
    for (const lamp of lamps) {
      if (!theme) for (let y = lamp.rope + 1; y < lamp.y; y++) frame.put(lamp.x + 2, y, lamp.lit ? 13 : 5);
      // A prompt answered right leaves its trigger pressed, lit by the answer's tier; one missed leaves it unpressed.
      if (lamp.lit) drawPressedTrigger(frame, lamp.rarity, lamp.x, lamp.y, time);
      else frame.sprite(TRIGGER_UNPRESSED, lamp.x, lamp.y);
    }
    if (game.chaos) {
      const lit = (rows: string[], name: "x" | "X", on: boolean) => rows.map((row) => row.replaceAll(name, on ? "x" : "r"));
      frame.block = 224;
      for (const line of lines) frame.sprite(lit(BUOY, "X", Math.floor(time * 1.2) % 2 === 0), gate - 2, line.rope - 3, "x");
      if (sub) {
        let rows = lit(lit(SUB, "x", blink), "X", !blink);
        if (sub.dx && Math.floor(time * 10) % 2) rows = rows.map((row, j) => (j === 11 || j === 13 ? `.${row.slice(1)}` : row));
        for (let k = 0; k < Math.floor(sub.fade * 4); k++) rows = rows.map((row) => row.replace(/[^.]/g, (char) => DARKER[char] ?? char));
        for (const at of subs) frame.sprite(rows, at.x, at.y, "x");
      }
    }
    frame.block = -1;

    if (game.phase !== "drop") this.freed = false;
    else if (!this.freed && game.phaseTime >= RELEASE && lead) {
      this.freed = true;
      for (let i = 0; i < 10; i++) this.bubbles.push({ x: lead.x + 6 + Math.random() * 10, y: lead.y - 2 + Math.random() * 8, size: 1 + Math.floor(Math.random() * 3), phase: Math.random() * 6 });
    }
    for (const line of lines) {
      if (line.going?.how !== "banned" || line.going.t < SNAP || line.going.t - dt >= SNAP) continue;
      for (let i = 0; i < 8; i++) this.bubbles.push({ x: line.x + 6 + Math.random() * 10, y: line.y - 4 + Math.random() * 6, size: 1 + Math.floor(Math.random() * 3), phase: Math.random() * 6 });
    }
    for (const line of lines) {
      if (line.spoken === undefined) continue;
      if (line.spoken > (this.spoken.get(line.name) ?? line.spoken)) {
        for (let i = 0; i < 4; i++) this.bubbles.push({ x: line.x + 10 + Math.random() * 4, y: line.y - 1 - i * 3, size: 1 + Math.floor(Math.random() * 2), phase: Math.random() * 6 });
      }
      this.spoken.set(line.name, line.spoken);
    }
    this.nextBubble -= dt;
    // One whose lantern has gone out in the dive breathes no more.
    if (this.nextBubble <= 0 && lead && !(lead.dying !== undefined && lead.dying >= LIGHTS_OUT)) {
      this.nextBubble = (0.5 + Math.random() * 0.9) * (1 - 0.7 * this.panic);
      this.bubbles.push({ x: lead.x + 11 + Math.random() * 3, y: lead.y - 3, size: 1 + Math.floor(Math.random() * 3), phase: Math.random() * 6 });
    }
    this.bubbles = this.bubbles.filter((bubble) => {
      bubble.y -= 13 * dt;
      bubble.x -= scroll + sideways;
      return bubble.y > -4 && colAt(Math.floor(bubble.x)) > startCol;
    });
    // On a map there is no water to breathe out into.
    if (!theme) for (const bubble of this.bubbles) {
      const x = Math.round(bubble.x + Math.sin(time * 2 + bubble.phase) * 1.5);
      const y = Math.round(bubble.y);
      const w = light(warm, x, y);
      const hi = w > 0.3 ? 16 : w > 0.1 ? 15 : 7;
      const lo = w > 0.3 ? 14 : w > 0.1 ? 13 : 5;
      if (bubble.size === 1) frame.put(x, y, lo);
      else if (bubble.size === 2) for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) frame.put(x + i, y + j, i + j ? lo : hi);
      else for (const [i, j, c] of [[1, 0, hi], [0, 1, hi], [2, 1, lo], [1, 2, lo]] as const) frame.put(x + i, y + j, c);
    }

    // On a wide screen in a dive the words stand on the right: a diver gone on so far that they would be under them is
    // named at the top instead, as one off the screen is.
    const ahead = wide && !everyPlace ? 172 : W;
    const unseen = (line: { x: number; y: number; out?: boolean }) => line.out || line.x + 21 < 0 || line.x + 21 > ahead || line.y + 25 < 0;
    // The one in focus is drawn in front, and the lanes behind before those in front of them. One who is out has been
    // hauled back.
    frame.block = 178;
    this.drawHorde(frame, ending ? horde : chasers, floorY, sink, time);
    const packed = turned ? 60 : chase ? diverX - CROWD_FIRST - CHASE_ROOM : Infinity;
    // Those who turn join the zombies there and then.
    const pursuit = this.pursuit;
    const joins = pursuit ? (name: string, left: number) => this.joined.has(name) || (join(pursuit, colAt(left), name) && !!this.joined.add(name)) : null;
    const crowd = theme && !crew ? this.drawCrowd(frame, game.crowd, diverX, floorY, time, dt, sink, turned || fighting, packed, overrun, joins, scroll) : null;
    if (crowd) this.rear = Math.min(crowd.rear, diverX);
    // At the ramp the foremost shoot down it; before it, the hindmost, nearest the zombies coming after them.
    if (ending && crowd && shooting) crowd.hands.slice(0, 5).forEach((hand, i) => lights.push(...this.shoot(frame, hand, horde, floorY, sink, time, i + 1)));
    if (fighting && crowd) crowd.hands.slice(-5).forEach((hand, i) => lights.push(...this.shoot(frame, hand, targets, floorY, sink, time, i + 1)));
    const shown = lines.filter((line) => !unseen(line)).sort((a, b) => Number(a.focus) - Number(b.focus) || lane(b.slot) - lane(a.slot));
    for (const { x, y, suit, lit, called, fade, going: away, dying: dead, spirit, rows, top, hand, leader } of shown) {
      // One hauled back goes out through the way in, and is not seen past it.
      const behind = (away && away.how !== "banned") || dead !== undefined ? gate : -Infinity;
      const veil = frame.veil;
      if (behind > -Infinity) frame.veil = (vx, vy) => vx < behind || !!veil?.(vx, vy);
      const draw = (rows: string[], left: number, from: number, glow?: string) => frame.sprite(spectral(faded(rows, fade), time, spirit), left, from, spirit ? undefined : glow);
      if (theme) {
        if (x < overrun) {
          // The zombies came up the ramp and over the player too.
          const zombie = ZOMBIES.shambler;
          const shambling = zombie.frames[Math.floor(time * zombie.fps) % zombie.frames.length]!;
          frame.sprite(shambling, x, y + FEET - shambling.length, zombie.glow);
          frame.veil = veil;
          continue;
        }
        // A leader glows, so that the others can see where they go.
        if (leader && !fade && !spirit && !dead) lights.push(...drawLeaderGlow(frame, rows, x, top, time));
        // A human, and the flashlight in their hand: lit, out, or blinking red while the host calls them.
        draw(rows, x, top, humanGlow(suit));
        const alarm = alarmed({ lit, called });
        const flashlight = lit ? FLASHLIGHT_ON : alarm ? FLASHLIGHT_CALLED : FLASHLIGHT_OFF;
        draw(turned ? mirror(flashlight) : flashlight, hand.x, hand.y, lit ? "w" : alarm ? "x" : undefined);
        if (shooting) lights.push(...this.shoot(frame, hand, horde, floorY, sink, time, 0, leader));
        frame.veil = veil;
        continue;
      }
      // They let go of the line once they are more ghost than diver.
      if (spirit < 0.5) draw(lit ? ["rRo"] : ["rrR"], x + 8, y - 1);
      draw(WORN[suit]![lit ? 1 : 0]!, x, y - over(suit), SUITS[suit]!.glow);
      if (!fade && !spirit) frame.put(x + 18, y + 16, lit ? 13 : 12);
      const alarm = alarmed({ lit, called });
      draw(lit ? LANTERN : alarm ? LANTERN_CALLED : LANTERN_OUT, x + 16, y + 17, lit ? "ac" : alarm ? "xc" : undefined);
      frame.veil = veil;
    }
    // The clamp holds the helmet from either side, so it is drawn over the diver.
    if (sub && sub.fade < 0.5) for (const at of subs) frame.sprite(sub.open ? CLAMP_OPEN : CLAMP_SHUT, at.x + 22, at.y + 16);
    frame.block = -1;

    const { tiny, medium } = FONTS;
    const right = wide && !everyPlace ? 180 : W - 2;
    // In a room a name has its own place, or two on a narrow screen where its neighbours hang lower.
    const room = Math.round(this.gap) * (wide ? 1 : 2) - 6;
    // Where the depth at the bottom right begins: a name at the bottom edge goes above it rather than into it.
    const depthLeft = game.phase === "title" ? W : W - 17 - measure(medium, formatMeters(this.reading).toUpperCase()) - measure(tiny, t().dive.distance);
    const heartsRight = this.turn?.hearts == null ? 0 : 8 + this.ownWidth(W);
    /** Where each name's crown is, or would be. */
    const crowns = new Map<string, { x: number; y: number }>();
    this.places.clear();
    this.names.clear();
    /** Where how to talk is shown over the player's own diver, which what others say keeps clear of. */
    let hint: { x: number; y: number; w: number; h: number } | null = null;
    /** Where what each diver named on screen says comes from: over the middle of `cx`, down to `y`, or from `y` down if `down`. */
    const anchors = new Map<string, { cx: number; y: number; down: boolean }>();
    for (const line of lines) {
      if (!line.name) continue;
      // One going is named on the way, until they are through the way in or out of view.
      if (line.going) {
        if (line.x + 21 > gate && line.y - 10 > 0 && line.y < H) drawText(frame, tiny, line.name, Math.max(2, line.x + 10 - (measure(tiny, line.name) >> 1)), line.y - 10, 6 - Math.min(2, Math.floor(line.fade * 3)));
        crowns.set(line.name, { x: line.x + 10 - (measure(tiny, line.name) >> 1) - 7, y: line.y - 10 });
        continue;
      }
      // One going out of the dive is not named once through the way in; with it out of view, they are named at the top edge.
      if (line.dying !== undefined && gate > 0 && line.x + 21 < gate) continue;
      // Out of the dive, a diver has a dead lantern after their name instead of hearts; their last heart flickers as they go.
      const gone = line.out || (line.dying ?? 0) >= HEART_GONE;
      const tag = line.depthLabel && !gone ? formatMeters(line.depth) : "";
      const left = line.hearts !== undefined && line.dying !== undefined && !gone && Math.floor(line.dying * 8) % 2 === 0 ? line.hearts + 1 : line.hearts;
      const hearts = gone ? 2 + OUT[0]!.length : left === undefined ? 0 : 2 + heartsWidth(left);
      const crown = line.host || line.muted ? 7 : 0;
      // While the crown flies to them it is not yet on their head; as it lands it glints.
      const flying = !!line.crowned && line.crowned.t < CROWN_SECONDS;
      const glint = line.crowned && !flying ? Math.max(0, 1 - (line.crowned.t - CROWN_SECONDS) / GLINT_SECONDS) : 0;
      // One off the screen, or gone on under the words, is named at its top edge, with an arrow the way they are.
      const above = unseen(line);
      const below = !above && line.y > H - 6;
      // A glance shows the diver in focus; the corners it would name the others in hold the depth and the verdict.
      if ((above || below) && this.glance) continue;
      if (above || below) {
        const text = tag ? `${line.name} ${tag}` : line.name;
        const width = 7 + crown + measure(tiny, text) + hearts;
        const x = Math.max(2, Math.min(right - width, line.x + 10 - (width >> 1)));
        const y = above ? 3 : x + width > depthLeft || x < heartsRight ? H - 33 : H - 10;
        const way = line.out ? UP : line.x + 21 < 0 ? LEFT : line.x + 21 > ahead ? RIGHT : above ? UP : DOWN;
        frame.sprite(way, x, way === LEFT || way === RIGHT ? y + 1 : y + 2);
        crowns.set(line.name, { x: x + 7, y });
        this.names.set(line.name, { x, y: y - 2, w: width, h: 11 });
        // The marks beside a name are five pixels tall, and stand in the middle of its seven.
        if (line.host && !flying) drawCrown(frame, x + 7, y + 1, 6);
        if (line.muted) drawMuted(frame, x + 7, y + 1, 6);
        const end = drawText(frame, tiny, text, x + 7 + crown, y, gone ? 5 : 6);
        if (gone) frame.sprite(OUT, end + 2, y + 1);
        else if (left !== undefined) drawHearts(frame, left, end + 2, y + 1);
        // What they say comes from where they are named: hanging under a name at the top, rising over one at the bottom.
        anchors.set(line.name, { cx: x + (width >> 1), y: above ? y + 9 : y - 2, down: above });
        continue;
      }
      const at = (width: number) => Math.max(2, Math.min(right - width, line.x + 10 - (width >> 1)));
      // One the top of the screen cuts through is named under the boots, as are those still held under a submarine.
      // One going out of the dive is hauled up past the top, their name going with them.
      const under = (line.y < (tag ? 22 : 12) && line.dying === undefined) || !!sub;
      const y = under ? line.y + 29 : line.y - 10;
      frame.emit = line.lit ? 70 : 0;
      const name = everyPlace ? clip(line.name, room - crown) : line.name;
      // The diver in focus has the mark before the name, which moves over only if the screen's edge leaves it no room.
      const chosen = this.lobby && this.chosen === line.name;
      const x = Math.max(chosen ? 8 : 2, at(crown + measure(tiny, name) + hearts));
      crowns.set(line.name, { x, y });
      this.names.set(line.name, { x, y: y - 2, w: crown + measure(tiny, name) + hearts, h: 11 });
      // A diver is pressed on their name or on themselves, the name being over their helmet or under their boots.
      const from = Math.min(y - 4, line.y);
      if (this.lobby) this.places.set(line.name, { x: line.x - 4, y: from, w: 30, h: Math.max(line.y + 28, y + 11) - from });
      if (chosen) drawMark(frame, x - 6, y + 1);
      if (line.host && !flying) {
        if (glint) frame.emit = Math.round(255 * glint);
        drawCrown(frame, x, y + 1, line.lit || glint ? 16 : 6);
        if (glint > 0.5) for (const [i, j] of [[2, -3], [2, -1], [1, -2], [3, -2]] as const) frame.put(x + i, y + j, 16);
        frame.emit = line.lit ? 70 : 0;
      }
      if (line.muted) drawMuted(frame, x, y + 1, line.lit ? 16 : 6);
      if (chosen) frame.emit = 70;
      const end = drawText(frame, tiny, name, x + crown, y, line.lit || chosen ? 16 : 6);
      frame.emit = 0;
      if (gone) frame.sprite(OUT, end + 2, y + 1);
      else if (left !== undefined) drawHearts(frame, left, end + 2, y + 1);
      if (tag) drawText(frame, tiny, tag, at(measure(tiny, tag)), under ? y + 9 : y - 9, 6);
      // Over the highest of their name, their depth and the player's own mark; over the helmet when they are named under the boots.
      anchors.set(line.name, { cx: line.x + 10, y: (under ? line.y : tag ? y - 9 : y) - (line.you && !under ? 6 : 0) - 1, down: false });
      if (line.you) {
        frame.emit = 90;
        // `end` is past the gap after the last letter.
        const middle = (x + end - tiny.gap - 1) >> 1;
        const bob = Math.round(Math.sin(time * 2.4));
        frame.sprite(CARET, middle - 2, y - 6 + bob, "a");
        frame.emit = 0;
        // Just after joining, "Tab" and a speech mark say how to talk; a phone has no Tab, and shows the mark alone.
        const talking = this.draft !== null || this.chat.some((chat) => chat.name === line.name && chat.age < speechSeconds(chat.text));
        if (line.joined !== undefined && line.joined < HINT_SECONDS && !talking && !this.glance) {
          const color = line.joined > HINT_SECONDS - HINT_FADE ? "5" : "7";
          const icon = SPEECH.map((row) => row.replaceAll("#", color));
          const top = y - 15 + bob;
          const key = this.touch ? "" : "TAB";
          const width = key ? measure(tiny, key) + 2 + 7 : 7;
          const left = middle - (width >> 1);
          if (key) drawText(frame, tiny, key, left, top, Number(color));
          frame.sprite(icon, left + width - 7, top);
          hint = { x: left - 1, y: top - 1, w: width + 2, h: 9 };
        }
      }
      if (line.lastDepth !== undefined) {
        const last = formatMeters(line.lastDepth);
        drawText(frame, tiny, last, at(measure(tiny, last)), line.y + 27, 5);
      }
    }

    // One not in view says it at the bottom left, after their name, as does one in a dive whose words would reach up into
    // the prompt; in the room, where the words lie at the bottom, a ghost says it from the sky at the top left. The newest
    // is nearest its diver: an older one it would cover goes up above it.
    this.speaking = null;
    if (this.lobby || this.turn) {
      // The corner is over the player's hearts, and over the button that opens what they say on a phone.
      const corner = this.talkButton ? H - 32 : H - 18;
      const place = (name: string, text: string, typing: boolean, lift: number): Speech | null => {
        const at = anchors.get(name);
        if (at) {
          const bubble = speech(text, at.cx, at.down ? at.y + lift : at.y - lift, W, typing, true, at.down);
          const clear = bubble.y >= this.hudBottom + 2 || bubble.x + bubble.w <= this.hudLeft - 4;
          if (!this.turn || clear) return bubble;
        }
        // Nor does a glance in a dive say in the corner what has no room by its diver.
        if (this.glance && !this.lobby) return null;
        return speech(typing ? text : `${name} ~ ${text}`, 0, this.lobby ? 0 : corner, W, typing, false, this.lobby);
      };
      const spoken: (Speech & { edge: number; ink: number; caret?: boolean; selected?: [number, number] | null })[] = [];
      const drafted = this.draft && place(this.draft.name, this.draft.text, true, 0);
      if (drafted) spoken.push({ ...drafted, edge: 15, ink: 7, caret: !this.selection && Math.floor(time * 2.5) % 2 === 0, selected: this.selection });
      const said = this.chat.filter((chat) => chat.age < speechSeconds(chat.text));
      for (const chat of said.toSorted((a, b) => a.age - b.age)) {
        const dim = speechSeconds(chat.text) - chat.age < SPEECH_FADE;
        const bubble = place(chat.name, chat.text, false, Math.round(Math.min(4, chat.age * 8)));
        if (!bubble) continue;
        const taken = hint ? [hint, ...spoken] : spoken;
        for (let i = 0; i < taken.length; i++) {
          const other = taken[i]!;
          const apart = bubble.x + bubble.w <= other.x || other.x + other.w <= bubble.x || bubble.y + bubble.h + 4 <= other.y || other.y + other.h + 4 <= bubble.y;
          if (apart) continue;
          bubble.y = bubble.down ? other.y + other.h + 5 : other.y - bubble.h - 5;
          i = -1;
        }
        spoken.push({ ...bubble, edge: chat.bad ? 18 : dim ? 4 : 5, ink: dim ? 5 : 7 });
      }
      for (const bubble of spoken.toReversed()) {
        drawSpeech(frame, bubble, bubble.edge, bubble.ink, bubble.caret, bubble.selected);
        this.cover(bubble.x, bubble.x + bubble.w, bubble.y, bubble.y + bubble.h);
      }
      if (drafted) this.speaking = spoken[0]!;
    }
    this.talkBox = null;
    if (this.talkButton) {
      const icon = SPEECH.map((row) => row.replaceAll("#", this.talkButton === "open" ? "a" : "7"));
      frame.sprite(icon, 6, H - 26);
      this.talkBox = { x: 2, y: H - 30, w: 15, h: 14 };
    }

    // The crown comes from above if the old host is not in view.
    for (const line of lines) {
      const to = crowns.get(line.name);
      if (!line.crowned || line.crowned.t >= CROWN_SECONDS || !to) {
        this.flights.delete(line.name);
        continue;
      }
      if (!this.flights.has(line.name)) this.flights.set(line.name, crowns.get(line.crowned.from) ?? { x: to.x, y: to.y - 20 });
      const from = this.flights.get(line.name)!;
      const p = line.crowned.t / CROWN_SECONDS;
      const k = p * p * (3 - 2 * p);
      frame.emit = 150;
      drawCrown(frame, Math.round(from.x + (to.x - from.x) * k), Math.round(from.y + (to.y - from.y) * k - 14 * Math.sin(Math.PI * p)), 16);
      frame.emit = 0;
    }

    this.ambient.drawNear(frame, water, lights, behindWords);
    // The cut to the ramp goes through black.
    if (ending && ending.dark > 0) {
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (ending.dark >= 1 || dither(x, y, ending.dark)) frame.put(x, y, 0);
      for (const one of lights) one.strength *= 1 - ending.dark;
    }
    const flash = nukeFlash(nuked);
    if (flash > 0) {
      frame.emit = Math.round(220 * flash);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (flash >= 1 || dither(x, y, flash)) frame.put(x, y, 16);
      frame.emit = 0;
    }
    // The map as it stands under the words, which the end screen dims behind it.
    if (this.world.length !== frame.color.length) this.world = new Uint8Array(frame.color.length);
    this.world.set(frame.color);
    this.drawWords(frame, game, menu, time, base, theme ? floorY : null, diving, covered);
    return lights;
  }

  /** Ease every diver of a room towards their depth, and the camera towards the one in focus. Says whether the camera moves. */
  /** Where each of the crowd stands, from the player's left edge, eased towards their place, and in which row. */
  /** `walked` is how far one has gone over the floor, for their gait, and `way` which way they go now: 0 standing. */
  private crowdAt = new Map<string, { dx: number; row: number; walked: number; way: number }>();
  /**
   * Where each place in the crowd stood last frame, the first behind the player first. A name new to the crowd starts
   * from its place's: as a dive starts the bots are swapped for players' names, who walk on from where the bots stood.
   */
  private crowdPlaces: number[] = [];

  /**
   * The other humans, behind the player: the nearest first, in rows, those further back higher up and in shadow. Each
   * moves up as those before them turn; one who has just turned stands a moment as a zombie, left behind.
   */
  /**
   * The other humans, behind the player at `x`, standing on the floor or the ramp as `sink` says, facing back the
   * way they came once `turned`, packed in close to hold the ramp. Those left of `overrun` have turned. Says where the
   * hindmost human is, and the hands of the front lane, the foremost first, of whom some shoot.
   */
  private drawCrowd(frame: Frame, crowd: Crowd, x: number, floor: number, time: number, dt: number, sink: (left: number) => number, turned: boolean, packed: number, overrun: number, joins: ((name: string, left: number) => boolean) | null, scroll: number) {
    // What the camera moved, they walked too; a cut is no walk.
    const carried = Math.abs(scroll) > 40 ? 0 : scroll;
    const people = stillHuman(crowd);
    const across = Math.ceil(people.length / CROWD_ROWS);
    const gap = Math.max(2, Math.min(CROWD_GAP, packed / Math.max(1, across)));
    people.forEach((name, k) => {
      const row = k % CROWD_ROWS;
      const target = -CROWD_FIRST - Math.floor(k / CROWD_ROWS) * gap - row * 5;
      const was = this.crowdPlaces[k];
      const at = this.crowdAt.get(name) ?? (was === undefined ? undefined : { dx: was, walked: nameHash(name) % 9 });
      // They walk to their place, as the crowd spreads out or packs in.
      const dx = at ? at.dx + Math.sign(target - at.dx) * Math.min(Math.abs(target - at.dx), CROWD_WALK * dt) : target;
      const over = at ? dx - at.dx + carried : 0;
      const way = Math.abs(over) > CROWD_STILL * dt ? Math.sign(over) : 0;
      this.crowdAt.set(name, { dx, row, walked: (at?.walked ?? nameHash(name) % 9) + Math.abs(over), way });
    });
    this.crowdPlaces = people.map((name) => this.crowdAt.get(name)!.dx);
    const turnedAge = new Map(crowd.feed.filter((kill) => kill.infected && !pending(kill) && kill.age < TURNED_SECONDS).map((kill) => [kill.victim, kill.age]));
    for (const name of this.crowdAt.keys()) if (!people.includes(name) && !turnedAge.has(name)) this.crowdAt.delete(name);
    // Each who turns is heard as they do; one already turned when first seen is not.
    for (const [name, age] of turnedAge) if (!this.screamed.has(name)) {
      this.screamed.add(name);
      if (age < 0.5) this.noise.infections++;
    }
    for (const name of this.screamed) if (!turnedAge.has(name)) this.screamed.delete(name);
    const hushed = frame.hushed;
    let rear = Infinity;
    const hands: { x: number; y: number; at: number }[] = [];
    for (let row = CROWD_ROWS - 1; row >= 0; row--) {
      frame.hushed = row > 0 ? () => true : hushed;
      for (const [name, at] of [...this.crowdAt].toReversed()) {
        if (at.row !== row) continue;
        const age = turnedAge.get(name);
        // One who has turned joins the zombies after the humans, if they have room; else they are left behind.
        if (age !== undefined && joins?.(name, Math.round(x + at.dx))) continue;
        const left = Math.round(x + at.dx - (age ?? 0) * 22);
        if (left < -22) continue;
        const feet = floor - row * 2 + sink(left);
        if (age === undefined && left >= overrun) {
          const suit = nameHash(name);
          // One on the move walks, facing the way they go, and does not shoot; one standing faces back once `turned`.
          const pose = at.way ? humanWalk(suit, at.walked) : humanRows(suit, time, nameHash(name) % 7, false);
          const back = at.way ? at.way < 0 : turned;
          const rows = back ? mirror(pose) : pose;
          frame.sprite(rows, left, feet - rows.length, humanGlow(suit));
          rear = Math.min(rear, left);
          const { hand } = standing(suit, left, feet, rows);
          if (row === 0 && !at.way) hands.push({ x: back ? 2 * left + rows[0]!.length - 4 - hand.x : hand.x, y: hand.y, at: left });
        } else {
          const zombie = ZOMBIES[zombieOf(name)];
          const rows = zombie.frames[Math.floor(time * zombie.fps + nameHash(name)) % zombie.frames.length]!;
          frame.sprite(rows, left, feet - rows.length, zombie.glow);
        }
      }
    }
    frame.hushed = hushed;
    return { rear, hands: hands.sort((a, b) => b.at - a.at) };
  }

  /** Where the last frame's hindmost human was, which the zombies at the ramp come no nearer than. */
  private rear = 0;
  /** Whether the zombies are over the top of the ramp. */
  private overrun = false;
  /** The zombies after the humans before the end of a dive on a map: see `pursue`. */
  private pursuit: Pursuit | null = null;
  /** The humans who have turned and joined it. */
  private joined = new Set<string>();

  /**
   * Those of the crowd to be infected as a zombie reaches them, the first to turn first, where they stood last frame:
   * `colOf` is the column of a left edge `dx` from the player's.
   */
  private prey(crowd: Crowd, colOf: (dx: number) => number): Prey[] {
    return crowd.feed.flatMap((kill) => {
      const at = kill.infected && kill.chased ? this.crowdAt.get(kill.victim) : undefined;
      return at ? [{ name: kill.victim, col: colOf(at.dx), wait: kill.wait }] : [];
    });
  }

  /** How the pursuit stands: `rear` is the column of the hindmost human, `off` one just off the left of the screen. */
  private chaseState(game: Game, rear: number, off: number, prey: Prey[], dt: number): PursuitState {
    const verdict = game.phase === "verdict";
    const played = game.swarm?.played;
    const rarity = played ? played.scored.reduce((sum, one) => sum + one.points, 0) : (game.result?.rarity ?? 0);
    return {
      round: game.round,
      phase: verdict ? "verdict" : "ask",
      close: verdict ? 1 : Math.min(1, Math.max(0, 1 - game.air / this.full(game))),
      t: verdict ? game.phaseTime : 0,
      correct: verdict && (played ? rarity > 0 : !!game.result?.correct),
      rarity,
      size: chasersFor(game.crowd.zombies.length),
      zombies: game.crowd.zombies,
      rear,
      off,
      prey,
      dt,
    };
  }

  /**
   * The zombies after the humans, from off the left, as far as they have come: with the bunker held they stop on the
   * ramp short of its top, or of the hindmost human, and are shot back from there, and the floor door's leading edge,
   * `door`, shoves them back down it as it slides shut, until they are stuck under the floor; with it `fell` they come
   * on up it, as far as where the humans held, `end`.
   */
  private horde(ending: Escape, lip: number, end: number, door: number, fell: boolean, time: number): Attacker[] {
    const out: Attacker[] = [];
    ATTACKERS.forEach((kind, i) => {
      // With too few humans left to hold it, they rush the ramp.
      const walked = (ending.chase - i * ZOMBIE_EVERY) * ZOMBIE_SPEED * (fell ? 1.6 : 1);
      if (walked <= 0) return;
      let x = lip - ZOMBIES_FROM + walked;
      let held = false;
      if (fell) {
        held = x > end - 21 - (i % 4) * 9;
        x = Math.min(x, end - 21 - (i % 4) * 9);
      } else {
        const wall = Math.min(lip - 17, this.rear - 14, door - 21) - (i % 4) * 7;
        held = x > wall;
        if (held) x = wall - 4 * Math.abs(Math.sin(time * 7 + i * 1.9));
      }
      out.push({ x: Math.round(x), kind, seed: i, walked: held ? null : walked });
    });
    return out;
  }

  private drawHorde(frame: Frame, horde: Attacker[], floor: number, sink: (left: number) => number, time: number) {
    for (const { x, kind, seed, walked, fade, lift = 0 } of horde) {
      const zombie = ZOMBIES[kind];
      // In the air its legs keep to one stride.
      const going =
        lift > 0 ? zombie.walk[HOP_STRIDE % zombie.walk.length]!
        : walked !== null ? walkRows(zombie.walk, walked + seed * 3)
        : zombie.frames[Math.floor(time * zombie.fps + seed * 3) % zombie.frames.length]!;
      // One shot dead fades.
      const rows = faded(going, fade ?? 0);
      frame.sprite(rows, x, floor + sink(x) - lift - rows.length, zombie.glow);
    }
  }

  /**
   * One human holding the ramp shooting at the foremost zombie from their `hand`, the `n`th of them: now and then a
   * flash at the muzzle, and a tracer on its way; a leader's is a laser, a long glowing streak in the Leader colour.
   * Returns the lights of the flash and the laser.
   */
  private shoot(frame: Frame, hand: { x: number; y: number }, horde: Attacker[], floor: number, sink: (left: number) => number, time: number, n: number, laser = false): Light[] {
    if (!horde.length) return [];
    const target = horde.reduce((a, b) => (b.x > a.x ? b : a));
    const period = 0.26 + (n % 3) * 0.05;
    const p = (time / period + n * 0.37) % 1;
    const [tx, ty] = [target.x + 14, floor + sink(target.x) - 15 + (n % 5)];
    // Each wrap of `p` is a new shot.
    const shot = Math.floor(time / period + n * 0.37);
    const key = laser ? -1 - n : n;
    if (this.shotAt.get(key) !== shot) {
      this.shotAt.set(key, shot);
      if (laser) this.noise.lasers++;
      else this.noise.shots++;
    }
    const emit = frame.emit;
    frame.emit = 255;
    const sx = Math.round(hand.x + (tx - hand.x) * p);
    const sy = Math.round(hand.y + (ty - hand.y) * p);
    const lights: Light[] = [];
    if (laser) {
      // The streak runs back from its head towards the muzzle, its last pixels white-hot.
      const from = Math.max(0, p - 0.3);
      const steps = Math.max(1, Math.ceil(Math.abs(tx - hand.x) * (p - from)));
      for (let k = 0; k <= steps; k++) {
        const q = from + ((p - from) * k) / steps;
        frame.put(Math.round(hand.x + (tx - hand.x) * q), Math.round(hand.y + (ty - hand.y) * q), k >= steps - 1 ? 16 : LEADER_INK);
      }
      lights.push({ x: sx, y: sy, radius: 12, rgb: [255, 120, 150], strength: 0.4 });
    } else for (let i = 0; i < 3; i++) frame.put(sx + i, sy, 15);
    const flash = p < 0.14;
    if (flash) {
      frame.put(hand.x - 1, hand.y, laser ? LEADER_INK : 16);
      frame.put(hand.x - 2, hand.y, laser ? 16 : 15);
      lights.push({ x: hand.x - 1, y: hand.y, radius: 16, rgb: laser ? [255, 120, 150] : [255, 200, 120], strength: 0.5 });
    }
    frame.emit = emit;
    return lights;
  }

  /**
   * Counts the zombies' footfalls and deaths for `noise`. Only the foremost walking zombie's feet are counted, as the
   * nearest the humans and loudest; the rest only make it louder (`walkers`). `round` is the pursuit's, null without one.
   */
  private listen(chasers: Attacker[], horde: Attacker[], shut: number, round: number | null, groundAt: (x: number) => Surface) {
    const walking = [...chasers, ...horde].filter((one) => one.walked !== null && !one.fade);
    this.noise.walkers = walking.length;
    const front = walking.reduce<Attacker | null>((a, b) => (a && a.x >= b.x ? a : b), null);
    // One in the air puts no foot down till it lands, which is heard as one.
    if (front?.lift) this.noise.rot = groundAt(front.x);
    else if (front) {
      const step = Math.floor(front.walked! / FOOTFALL);
      if (this.shuffle && this.shuffle.seed === front.seed && this.shuffle.step !== step) this.noise.shuffles++;
      this.shuffle = { seed: front.seed, step };
      this.noise.rot = groundAt(front.x);
    } else this.shuffle = null;
    if (round === null) this.killed.clear();
    for (const one of chasers) {
      const key = `${round}:${one.seed}`;
      if (one.fade && !this.killed.has(key)) {
        this.killed.add(key);
        this.noise.kills++;
      }
    }
    this.noise.door = shut;
  }

  /** `keep` is where a diver may go from one depth towards another: on a map, a gate holds them back. */
  private follow(crew: Crew[], dt: number, keep?: (from: number, to: number) => number): boolean {
    for (const diver of crew) {
      const at = this.slots.get(diver.name);
      this.slots.set(diver.name, at === undefined || diver.going ? diver.slot : approach(at, diver.slot, 1 - Math.exp(-dt * 5), 1.5 * dt));
      const was = this.shown.get(diver.name);
      // A diver first seen is shown where they are, their lamps long reached: no lamp flares or rings for them.
      if (was === undefined) this.marks.set(diver.name, new Map(diver.lamps?.map((_, i) => [i, -Infinity])));
      const rate = diver.quick ? 7 : 1.6;
      const next = was === undefined || diver.hauled ? diver.depth : approach(was, diver.depth, 1 - Math.exp(-dt * rate), 25 * dt);
      this.shown.set(diver.name, keep && was !== undefined && !diver.hauled ? keep(was, next) : next);
    }
    const focus = crew.find((diver) => diver.focus) ?? crew[0];
    // A room of ghosts alone has nobody to look at: the camera stays where it is.
    if (!focus) return false;
    const depth = (this.held = this.shown.get(focus.name)!);
    // Every diver goes along the same way: the camera only has to come to how far the one in focus has gone.
    const x = 0;
    if (this.locked !== focus.name) {
      if (this.travel?.name !== focus.name) this.travel = { name: focus.name, depth: this.depth, across: this.across, time: 0 };
      const travel = this.travel;
      travel.time += dt;
      // The diver it goes to may still be sinking, so the end moves with them.
      const t = Math.min(1, travel.time / TRAVEL_SECONDS);
      const k = t * t * (3 - 2 * t);
      this.depth = travel.depth + (depth - travel.depth) * k;
      this.across = travel.across + (x - travel.across) * k;
      if (t === 1) this.locked = focus.name;
    }
    if (this.locked === focus.name) {
      this.depth = depth;
      this.across = x;
    }
    return this.locked !== focus.name || Math.abs(focus.depth - depth) > 4;
  }

  /** The depth shown. In a room it is the player's own, whoever is on screen; one who only watches sees the depth of the diver in focus. */
  private get reading(): number {
    return this.turn ? (this.turn.ownDepth ?? this.held) : Math.min(this.depth, this.scored);
  }

  /** How wide the player's own hearts and bar are. */
  private ownWidth(W: number): number {
    const hearts = this.turn?.hearts ?? 0;
    return heartsWidth(hearts) + (hearts < MAX_HEARTS ? 4 + 10 * (W >= 300 ? 4 : 3) + 2 + 5 : 0);
  }

  /** The seconds of air a turn starts with. */
  private full(game: Game): number {
    return this.turn?.air ?? fullAir(game);
  }

  nameAt(x: number, y: number): string | null {
    for (const [name, at] of this.names) if (x >= at.x && x < at.x + at.w && y >= at.y && y < at.y + at.h) return name;
    return null;
  }

  /** Which line of the title menu is at a point of the frame. No line has an index outside the menu. */
  menuAt(x: number, y: number): number {
    return x < this.menuLeft - 8 ? -1 : Math.floor((y - this.menuTop + 2) / MENU_ROW);
  }

  /** Remember where words are, with a little room around them, so that the lines in the water break behind them. */
  cover(from: number, to: number, top: number, bottom: number) {
    for (let y = Math.max(0, top - 2); y <= Math.min(this.wordsFrom.length - 1, bottom + 2); y++) {
      this.wordsFrom[y] = Math.min(this.wordsFrom[y]!, from - 4);
      this.wordsTo[y] = Math.max(this.wordsTo[y]!, to + 3);
    }
  }

  /** The player's latest answers to a swarm's prompt on one row. Returns the row under it. */
  private drawAnswers(frame: Frame, mine: SwarmAnswer[], round: number, left: number, top: number, room: number, time: number): number {
    const { tiny } = FONTS;
    const ease = 1 - Math.exp(-this.dt * 16);
    const latest = mine.slice(-SHOWN_ANSWERS).toReversed();
    const keys = new Set(latest.map((_, rank) => `${round}:${mine.length - 1 - rank}`));
    for (const [key, one] of this.row) {
      if (!key.startsWith(`${round}:`) || (one.left !== undefined && time - one.left > LEAVE_SECONDS)) this.row.delete(key);
      else if (!keys.has(key)) one.left ??= time;
    }
    let place = left;
    // The newest is not drawn until the one after it has moved out of its way.
    let opened = Infinity;
    let newest: string | null = null;
    latest.forEach(({ text, answer }, rank) => {
      const key = `${round}:${mine.length - 1 - rank}`;
      const word = plain(answer ?? text);
      const one = this.row.get(key) ?? { x: left, word, right: answer !== null, came: time };
      this.row.set(key, one);
      one.x += (place - one.x) * ease;
      if (rank === 0) newest = key;
      if (rank === 1) opened = one.x - left;
      place += measure(tiny, word) + 6;
    });
    for (const one of this.row.values()) if (one.left !== undefined) one.x += (place + 12 - one.x) * ease;
    for (const [key, { x, word, right, came, left: leaving }] of this.row) {
      const at = Math.round(x);
      const end = at + measure(tiny, word);
      if (end > left + room || (key === newest && end + 3 > left + opened)) continue;
      const gone = leaving === undefined ? 0 : (time - leaving) / LEAVE_SECONDS;
      const color = gone > 0.5 ? (right ? 4 : 3) : gone > 0 ? (right ? 6 : 4) : right ? 9 : 5;
      frame.emit = right && !gone ? (time - came < 0.3 ? 220 : 90) : 0;
      drawText(frame, tiny, word, at, top, time - came < 0.3 && right ? 10 : color);
      frame.emit = 0;
      if (!right) for (let i = at - 1; i <= end; i++) frame.put(i, top + 4, color);
      this.cover(at, end, top, top + tiny.height + 1);
    }
    return top + tiny.height + 4;
  }

  /** `floor` is the row a map's floor is walked on, or null in the sea. */
  private drawWords(frame: Frame, game: Game, menu: Menu, time: number, base: number, floor: number | null, diving: boolean, covered: boolean) {
    const { width: W, height: H } = frame;
    const { tiny, medium, large, huge } = FONTS;
    const wide = W >= 300;
    const x = wide ? (this.crew ? 184 : 170) : 10;
    this.hudLeft = x;
    const room = this.glance ? W - GLANCE_LINE - 12 - x : W - x - (wide ? 8 : 10);
    const answerY = base + (wide ? 10 : 32);
    const amber = (tall: number) => (row: number) => (row < tall * 0.3 ? 16 : row < tall * 0.8 ? 15 : 14);

    this.wordsFrom.fill(W);
    this.wordsTo.fill(-1);
    const cover = this.cover.bind(this);
    const say = (font: Font, text: string, tx: number, ty: number, color: Parameters<typeof drawText>[5], right = false) => {
      const end = drawText(frame, font, text, tx, ty, color, right);
      cover(right ? tx - measure(font, text) : tx, right ? tx : end, ty, ty + font.height + 1);
      return end;
    };
    // Returns where the last line is and ends.
    const sayWrapped = (font: Font, text: string, ty: number, color: Parameters<typeof drawText>[5]) => {
      let end = x;
      let y = ty;
      wrap(font, text, room).forEach((line, i) => (end = say(font, line, x, (y = ty + i * pitch(font, text)), color)));
      return { end, y };
    };
    const key = (kx: number, ky: number, label: string) => cover(kx, drawKey(frame, kx, ky, label, this.touch), ky, ky + KEY_TALL);
    // On a map, the chat: on the left, above the hearts, its newest lines. Alone, the kill feed: on the right, over the
    // distance and under all the words above (`above`), as many of its newest lines as fit there. A glance has the diver
    // there. On a narrow screen the feed stands over the chat.
    const corners = (above: number) => {
      const turn = this.turn;
      const chat = floor !== null && !turn && !this.glance ? shownChat(game.chat) : [];
      const chatRoom = wide ? Math.min(170, (W >> 1) - 8) : W - 8;
      const chatTop = chat.length ? drawChat(frame, chat, t().chat.console, 4, wide ? above : Math.max(above, H - 29 - 3 * 10), H - 29, chatRoom) : H - 28;
      if (chat.length) cover(2, 6 + chatRoom, chatTop, H - 28);
      if (!turn && !this.glance) drawFeed(frame, shown(game.crowd).slice(wide ? -4 : -3), W - 4, above, wide ? H - 29 : chatTop - 3, wide ? W - x : W - 8);
    };

    if (game.phase === "title") {
      if (covered) return;
      const below = floor === null ? null : floor + FLOOR_DEEP + 8;
      // Where the name may stand left of the menu (see below), it is no wider than the room there.
      const font = fit([huge, large, medium], "ZE_LLION", below !== null && !this.glance && wide ? x - TITLE_GAP - 10 : room);
      // Jersey's "_" sits below the line, as deep as a fifth of its capitals: the words under the name start below it.
      const tall = font.height + descent(font, "ZE_LLION");
      const note = menu.note ?? t().title.tagline;
      const gap = pitch(tiny, note, tiny.height + 3);
      const menuTall = this.glance ? 0 : menu.items.length * MENU_ROW - 4;
      const named = (left: number, titleY: number, width = room) => {
        const under = wrap(tiny, note, width);
        frame.emit = 110;
        say(font, "ZE_LLION", left, titleY, nameInk(left, measure(font, "ZE_LLION")));
        frame.emit = 0;
        const top = titleY + 4 + tall + 2 + rise(tiny, note);
        under.forEach((line, i) => say(tiny, line, left, top + i * gap, menu.note ? 18 : 6));
        return top + 4 + under.length * gap;
      };
      // On a map the words are under its floor, clear of it: on a wide screen the name on the left, under the crowd, and
      // the menu on the right; on a narrow one the menu under the name. Where they do not fit there, they are as in the sea.
      const under = wrap(tiny, note, room).length;
      const menuX = x;
      const nameTall = 4 + tall + 2 + rise(tiny, note) + 4 + under * gap;
      if (below !== null && !this.glance && wide && below + Math.max(nameTall, menuTall) <= H - 4) {
        // The name and the line under it end a little before the menu, as wide as they need and no further left than the edge.
        const left = Math.max(10, x - TITLE_GAP - Math.max(measure(font, "ZE_LLION"), measure(tiny, note)));
        named(left, below - 4, x - TITLE_GAP - left);
        this.menuTop = below;
      } else if (below !== null && !this.glance && !wide && below + nameTall + menuTall <= H - 4) {
        this.menuTop = named(x, below - 4);
      } else {
        const titleY = wide ? base - 4 : this.glance ? 8 : base + 32;
        // On a short screen the title stands higher, as far as it must for its last line to fit.
        const lift = Math.max(0, Math.min(titleY - 4, titleY + nameTall + menuTall - H));
        this.menuTop = named(x, titleY - lift);
      }
      this.menuLeft = menuX;
      if (!this.glance) menu.items.forEach((item, i) => {
        const y = this.menuTop + i * MENU_ROW;
        const chosen = i === menu.choice;
        while (measure(tiny, item) > W - 10 - menuX) item = item.slice(0, -1);
        if (chosen) drawMark(frame, menuX - 6, y + 3);
        frame.emit = chosen ? 70 : 0;
        say(tiny, item, menuX, y + 2, chosen ? 16 : 7);
        frame.emit = 0;
        cover(menuX - 6, menuX, y + 3, y + 8);
      });
      return;
    }

    const depth = formatMeters(this.reading).toUpperCase();
    frame.emit = 255;
    say(medium, depth, W - 8, H - 8 - medium.height, amber(medium.height), true);
    frame.emit = 0;
    say(tiny, t().dive.distance, W - 8 - measure(medium, depth) - 5, H - 8 - tiny.height, 6, true);
    // Alone, the humans left: a room's dive is the room's.
    if (!this.turn) {
      const left = String(humansLeft(game.crowd));
      frame.emit = 160;
      say(medium, left, 8, H - 8 - medium.height, amber(medium.height));
      frame.emit = 0;
      say(tiny, t().dive.humans, 8 + measure(medium, left) + 5, H - 8 - tiny.height, 6);
    }
    // In "longest" the player's own hearts, then the bar that wins one more (none with the most hearts).
    const hearts = this.turn?.hearts;
    if (hearts != null) drawHearts(frame, hearts, 8, H - 13);
    if (hearts != null && hearts < MAX_HEARTS) {
      const start = 8 + heartsWidth(hearts) + 4;
      const pitch = W >= 300 ? 4 : 3;
      const full = Math.floor((this.turn!.bar / this.turn!.barFull) * 10);
      for (let i = 0; i < 10; i++) {
        frame.emit = i < full ? 140 : 0;
        for (let j = 0; j < 3; j++) for (let k = 0; k < pitch - 1; k++) frame.put(start + i * pitch + k, H - 12 + j, i < full ? 9 : 3);
      }
      frame.emit = 0;
      frame.sprite(SPENT, start + 10 * pitch + 2, H - 13);
    }

    // At the end on a map, what the humans are doing at the ramp instead of the prompt.
    if (this.escaping && !this.turn) {
      let under = 14;
      if (this.escaping.chase > 0) {
        const held = !this.overrun;
        const words = held ? t().dive.holdRamp : t().dive.rampFell;
        const font = fit([large, medium, tiny], words, W - 16);
        frame.emit = held ? 200 : 120;
        drawText(frame, font, words, Math.round((W - measure(font, words)) / 2), 14, held ? amber(font.height) : 18);
        frame.emit = 0;
        under += font.height + 6;
      }
      // The map's message as the bunker closes, and the zombies it kills once the humans have held it.
      corners(under);
      return;
    }
    // A finished dive has no prompt.
    const prompt = game.prompts[game.round];
    // While the submarine lets the diver go, the first prompt is not yet asked.
    if (!prompt || game.phase === "drop") return;
    const asking = game.phase === "ask";
    const head = `${plain(prompt.pack)} ~ ${t().count(game.round + 1, game.prompts.length)}`;
    const watching = this.turn?.watching ? t().dive.watching(this.turn.watching) : "";
    // The count of those watching keeps together: when it does not fit after the number, it takes a line of its own.
    const together = watching && measure(tiny, `${head} ~ ${watching}`) <= room;
    let headY = sayWrapped(tiny, together ? `${head} ~ ${watching}` : head, 11, 6).y;
    if (watching && !together) headY = sayWrapped(tiny, watching, headY + pitch(tiny, watching), 6).y;
    const promptY = headY + tiny.height + 5;
    // In a glance a long prompt takes the small letters, so the depth keeps the foot of the screen.
    const small = this.glance && wrap(medium, plain(prompt.text), room).length > 3;
    const promptFont = small ? tiny : medium;
    const promptPitch = small ? pitch(tiny, plain(prompt.text)) : pitch(medium, plain(prompt.text), medium.height + 4);
    const lines = wrap(promptFont, plain(prompt.text), room);
    lines.forEach((line, i) => say(promptFont, line, x, promptY + i * promptPitch, asking ? 7 : 6));
    const turn = this.turn;
    // In a room the row of the air is kept when there is no air to show, so that the answers taken under it stay put.
    this.hudBottom = promptY + lines.length * promptPitch + (asking || turn ? tiny.height + 5 : 0);
    // The answers taken are for the one typing, and nobody types in a glance.
    if (turn?.taken.length && !this.glance) this.hudBottom = sayWrapped(tiny, t().dive.taken(turn.taken.map(plain).join(", ")), this.hudBottom + 4, 6).y + tiny.height + 5;
    if (asking) {
      const y = promptY + lines.length * promptPitch + 4;
      const low = game.air <= this.full(game) / 3;
      const left = Math.ceil((game.air / this.full(game)) * 15);
      const blink = Math.floor(time * (low ? 5 : 2)) % 2 === 0;
      const pitch = room >= 100 ? 4 : 3;
      const start = say(tiny, t().dive.air, x, y, low ? 18 : 6) + 4;
      for (let i = 0; i < 15; i++) {
        // The last one left blinks, so the count is seen to be running.
        const color = i >= left ? 3 : low ? (blink ? 18 : 12) : i === left - 1 && !blink ? 8 : 9;
        frame.emit = i < left ? 140 : 0;
        for (let j = 0; j < 3; j++) for (let k = 0; k < pitch - 1; k++) frame.put(start + i * pitch + k, y + 2 + j, color);
      }
      frame.emit = low ? 200 : 0;
      say(low ? medium : tiny, `${Math.ceil(game.air)}`, start + 15 * pitch + 3, low ? y - ((medium.height - tiny.height) >> 1) : y, low ? 18 : 6);
      frame.emit = 0;
    }

    if (covered) return;
    // A single player's swarm is told as a room's, with nobody else's answers to play back.
    const swarm = turn ? turn.swarm : game.swarm && { ...game.swarm, showing: null };
    // In a room the answers taken can reach down to the typing: it then moves down out of their way.
    // In a glance the diver hangs beside the words, not over them.
    const typingY = this.glance ? this.hudBottom + TURN_ABOVE + 2 : turn || swarm ? Math.max(answerY, this.hudBottom + TURN_ABOVE + 2) : answerY;
    const result = game.result;
    /** Where what the player types ahead of their turn goes. */
    let below: number;
    /** The lowest row the words above reach. */
    let lowest = 0;
    const tellTurn = () => {
      if (turn?.offline) say(tiny, t().rooms.reconnecting, x, typingY - TURN_ABOVE, 18);
      else if (turn ? turn.yours : swarm) say(tiny, swarm ? t().dive.answerAll : t().dive.yourTurn, x, typingY - TURN_ABOVE, 15);
      // One who joined during the dive only watches it, and is told so where a diver is told their turn has come.
      else if (turn?.watcher) say(tiny, t().dive.watcher, x, typingY - TURN_ABOVE, 6);
    };
    if (this.glance) {
      // Nothing can be typed in a glance, and the depth takes the foot of the screen: one line, where the turn is told,
      // says what is happening. The depth already counts what a swarm's answers add up to.
      const line = typingY - TURN_ABOVE;
      const shout = (text: string, good: boolean) => {
        frame.emit = good ? 255 : 0;
        sayWrapped(fit([medium, tiny], text, room), text, line, good ? 10 : 18);
        frame.emit = 0;
      };
      const gained = (answer: string, rarity: number) => `${plain(answer)} +${formatMeters(rarity * METERS_PER_POINT)}`;
      if (swarm && !asking) {
        const played = swarm.played;
        const one = played?.out ? played.scored[played.out - 1]! : null;
        if (one) shout(gained(one.answer, one.points), true);
        else if (played?.started) shout(t().dive.noLight, false);
      } else if (swarm && game.air <= 0) shout(t().dive.timesUp, false);
      else if (result) shout(result.correct ? gained(result.answer, result.rarity) : t().dive.outOfAir, result.correct);
      else if (swarm?.mine.length) this.drawAnswers(frame, swarm.mine, game.round, x, line, room, time);
      else tellTurn();
      below = typingY;
    } else if (swarm && !asking) {
      below = swarm.showing ? sayWrapped(tiny, t().dive.answersOf(plain(swarm.showing)), typingY - TURN_ABOVE, 6).y + TURN_ABOVE : typingY;
      const played = swarm.played;
      const one = played?.out ? played.scored[played.out - 1]! : null;
      if (one) {
        const text = plain(one.answer);
        const font = fit([large, medium, tiny], text, room);
        const tall = font.height;
        frame.emit = 255;
        const last = sayWrapped(font, text, below, (row) => (row < tall * 0.22 ? 11 : row < tall * 0.8 ? 10 : 9));
        let y = last.y + tall + 7;
        const gain = `+${formatMeters(one.points * METERS_PER_POINT)}`;
        const end = say(tiny, gain, x, y, 10);
        frame.emit = 0;
        if (one.shared > 1) say(tiny, `~ ${t().dive.sharedBy(one.shared)}`, end + 3, y, 9);
        const sum = played!.scored.slice(0, played!.out).reduce((total, each) => total + each.points, 0);
        y += tiny.height + 3 + rise(tiny, t().dive.inAll("0"));
        say(tiny, t().dive.inAll(`+${formatMeters(sum * METERS_PER_POINT)}`), x, y, 6);
        below = y + tiny.height + 7;
      } else if (played?.started) {
        // Nothing they gave was right: no lamp is lit.
        const last = sayWrapped(medium, t().dive.noLight, below, 18);
        below = last.y + 20;
      }
    } else if (swarm && game.air <= 0) {
      // The last answers sent are waited on before the playback.
      const words = t().dive.timesUp;
      sayWrapped(fit([large, medium, tiny], words, room), words, typingY, 18);
      below = this.drawAnswers(frame, swarm.mine, game.round, x, typingY + large.height + 20, room, time);
    } else if (!result) {
      const typed = plain(game.input);
      const font = fit([large, medium, tiny], `${typed}_`, room);
      // In a room everyone sees what the diver whose turn it is types; only the diver has the caret, unless it reaches nobody.
      const yours = !turn || (turn.yours && !turn.offline);
      tellTurn();
      const selected = yours && !this.draft ? this.selection : null;
      if (selected) drawSelection(frame, font, typed, wrap(font, typed, room), selected[0], selected[1], x, typingY, pitch(font, typed));
      const { end, y } = sayWrapped(font, typed, typingY, yours ? 7 : 6);
      if (yours && !selected && Math.floor(time * 2.5) % 2 === 0) {
        frame.emit = 200;
        for (let j = 0; j < font.height; j++) for (let i = 0; i < (font === tiny ? 1 : font.height / 5); i++) frame.put(end + i, y + j, 16);
        frame.emit = 0;
      }
      // An answer with the judge is named while it is there, a wrong one briefly after; the diver can try again while the air lasts.
      const rejected = game.rejected;
      if (game.judging) {
        sayWrapped(tiny, `${plain(game.judging).slice(0, 18)} ~ ${".".repeat(1 + (Math.floor(time * 3) % 3))}`, y + font.height + 7, 6);
      } else if (rejected && game.phaseTime - rejected.at < 1.6) {
        const why = swarm?.repeated ? t().dive.saidAlready : turn?.refusedTaken ? t().dive.takenAnswer : t().dive.noLight;
        sayWrapped(tiny, `${plain(rejected.text).slice(0, 18)} ~ ${why}`, y + font.height + 7, 18);
      }
      below = y + font.height + 7 + tiny.height + 4;
      if (swarm) below = this.drawAnswers(frame, swarm.mine, game.round, x, below + 4, room, time);
    } else {
      const text = result.correct ? plain(result.answer) : t().dive.outOfAir;
      const font = fit([large, medium, tiny], text, room);
      const tall = font.height;
      // A right answer is in its tier's colour, and the rarer the brighter it shines.
      frame.emit = result.correct ? tierGlow(result.rarity) : 0;
      const last = sayWrapped(font, text, typingY, result.correct ? tierInk(result.rarity, tall) : 18);
      const gain = `+${formatMeters(result.rarity * METERS_PER_POINT)}`;
      const note = result.correct ? `~ ${lightOf(result.rarity)}` : "";
      let y = last.y + tall + 7 + rise(tiny, result.correct ? note : t().dive.noLight);
      const ink = result.correct ? tierNote(result.rarity) : 18;
      const end = say(tiny, result.correct ? gain : t().dive.noLight, x, y, ink);
      frame.emit = 0;
      if (end + 3 + measure(tiny, note) > W - 4) say(tiny, note, x, (y += tiny.height + 3 + rise(tiny, note)), ink);
      else say(tiny, note, end + 3, y, ink);
      // In a room the next turn comes by itself. Over a phone's keyboard there may be no room above the depth: its own Enter key is there.
      if (!turn && !this.glance && !diving && game.phase === "verdict" && game.phaseTime > 0.6 && y + 13 + KEY_TALL <= H - 24) {
        key(x, y + 12, game.round + 1 === game.prompts.length ? t().dive.endDive : t().dive.keepGoing);
      }
      below = y + tiny.height + 7;
      // Where the key to go on is, or will be.
      lowest = y + 14 + KEY_TALL;
    }
    if (turn?.ahead && !this.glance) {
      const { end, y } = sayWrapped(tiny, plain(turn.ahead), below, 5);
      if (Math.floor(time * 2.5) % 2 === 0) for (let j = 0; j < tiny.height; j++) frame.put(end, y + j, 5);
    }
    corners(Math.max(lowest, below) + 3);
  }
}

/** Words in a bubble: where it stands, the diver it points down to (`cx`) if `tail`, and its lines. */
type Speech = { x: number; y: number; w: number; h: number; cx: number; tail: boolean; down: boolean; said: string; lines: string[]; gap: number; above: number };

/**
 * The bubble of words said over (cx, edge), standing as low as it can, or with `down` hanging under it as high as it
 * can; `typing` leaves room for a caret.
 */
function speech(text: string, cx: number, edge: number, W: number, typing: boolean, tail: boolean, down: boolean): Speech {
  const { tiny } = FONTS;
  const said = plain(text);
  const lines = said ? wrap(tiny, said, Math.min(84, W - 12)) : [""];
  const gap = pitch(tiny, said, tiny.height + 2);
  const above = rise(tiny, said);
  const w = Math.max(...lines.map((line) => measure(tiny, line))) + (typing ? 9 : 7);
  const h = lines.length * gap + 3 + above;
  return { x: Math.max(2, Math.min(W - w - 2, cx - (w >> 1))), y: down ? edge + 4 : edge - h - 4, w, h, cx, tail, down, said, lines, gap, above };
}

/** With `caret` true, a caret after the words; `selected` letters of them have the background of a selection. */
function drawSpeech(frame: Frame, { x, y, w, h, cx, tail, down, lines, gap, above, said }: Speech, edge: number, ink: number, caret?: boolean, selected?: [number, number] | null) {
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const rim = i === 0 || j === 0 || i === w - 1 || j === h - 1;
      const corner = (i === 0 || i === w - 1) && (j === 0 || j === h - 1);
      if (!corner) frame.put(x + i, y + j, rim ? edge : 0);
    }
  }
  if (tail && down) {
    frame.put(cx, y - 2, edge);
    frame.put(cx - 1, y - 4, edge);
  } else if (tail) {
    frame.put(cx, y + h + 1, edge);
    frame.put(cx - 1, y + h + 3, edge);
  }
  if (selected) drawSelection(frame, FONTS.tiny, said, lines, selected[0], selected[1], x + 3, y + 2 + above, gap);
  let end = x + 3;
  lines.forEach((line, i) => (end = drawText(frame, FONTS.tiny, line, x + 3, y + 2 + above + i * gap, ink)));
  if (caret) for (let j = 0; j < FONTS.tiny.height; j++) frame.put(end, y + 2 + above + (lines.length - 1) * gap + j, 16);
}

/**
 * Where the submarine of a chaos dive is: how far it has gone from where it held the diver, across and down, how far into
 * the dark it has faded (0 to 1), and whether its clamp is open. Null when there is no submarine: it brings the diver
 * and goes, and comes back for the haul.
 */
function vessel(game: Game): { dx: number; dy: number; fade: number; open: boolean } | null {
  if (!game.chaos) return null;
  if (game.phase === "ascent" || game.phase === "done") return { dx: 0, dy: 0, fade: 0, open: true };
  if (game.phase !== "drop") return null;
  const t = game.phaseTime;
  const gone = Math.max(0, t - LEAVE);
  const dx = Math.round(24 * gone * gone);
  return { dx, dy: Math.round(dx * 0.25), fade: Math.min(1, Math.max(0, (t - 2.6) / 1.4)), open: t >= RELEASE };
}

/** How far above their place on the line the diver of a chaos dive is still held by the clamp, or is falling from it. */
function held(game: Game): number {
  if (!game.chaos || game.phase !== "drop") return 0;
  const fall = Math.min(1, Math.max(0, (game.phaseTime - RELEASE) / 0.3));
  return Math.round(CLAMPED * (1 - fall * fall));
}

/** Returns the x where it ends. */
function drawKey(frame: Frame, x: number, y: number, label: string, touch: boolean) {
  if (touch) {
    const end = drawText(frame, FONTS.tiny, label, x + 4, y + 3, 7);
    frame.sprite(FORWARD, end + 3, y + 4);
    const right = end + 11;
    for (let i = x + 1; i < right; i++) {
      frame.put(i, y, 6);
      frame.put(i, y + KEY_TALL, 5);
    }
    for (let j = 1; j < KEY_TALL; j++) {
      frame.put(x, y + j, 6);
      frame.put(right, y + j, 5);
    }
    return right;
  }
  // The key's box, as wide as its name.
  const wide = measure(FONTS.tiny, "Enter") + 5;
  for (let i = 1; i < wide; i++) {
    frame.put(x + i, y, 6);
    frame.put(x + i, y + KEY_TALL - 2, 5);
  }
  for (let j = 1; j < KEY_TALL - 2; j++) {
    frame.put(x, y + j, 6);
    frame.put(x + wide, y + j, 5);
  }
  drawText(frame, FONTS.tiny, "Enter", x + 3, y + 2, 7);
  const end = drawText(frame, FONTS.tiny, label, x + wide + 5, y + 2, 7);
  frame.sprite(FORWARD, end + 3, y + 3);
  return end + 8;
}

/** How wide a row of hearts is: as many as the diver has, and never fewer than they started with. */
function heartsWidth(hearts: number): number {
  return Math.max(hearts, START_HEARTS) * 6 - 1;
}

/** Returns the x where it ends. */
function drawHearts(frame: Frame, hearts: number, x: number, y: number): number {
  for (let i = 0; i < Math.max(hearts, START_HEARTS); i++) {
    frame.emit = i < hearts ? 80 : 0;
    frame.sprite(i < hearts ? HEART : SPENT, x + i * 6, y);
  }
  frame.emit = 0;
  return x + heartsWidth(hearts);
}
