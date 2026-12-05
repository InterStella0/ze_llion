import { TIERS } from "../../shared/types";
import { PALETTE, type Frame, type Light } from "./frame";
import { PEOPLE, dress, glowOf, skinOf, type PersonKind } from "./skins";
import { tierNote, tierOf } from "./tiers";

/**
 * On a map the players are humans, each holding a flashlight that throws its beam ahead, the way they go. Which human a
 * player is, and in what colours, follows the suit they wear: see `SKINS`.
 */

/** Where each human's hand is, from the top left of their sprite: the flashlight is held there. */
const HAND: Record<PersonKind, [x: number, y: number]> = {
  armoured: [17, 13],
  hooded: [17, 13],
  shark: [16, 13],
  chrome: [20, 12],
  troll: [20, 13],
  brawler: [20, 10],
};

/** Columns walked for each frame of a walk cycle: a stride is about 6, so the feet keep to the floor. */
export const STEP = 2;

/** The frame of a walk cycle (a human's or a zombie's) for one `along` columns from anywhere, either way. */
export function walkRows(walk: string[][], along: number): string[] {
  const at = Math.floor(along / STEP);
  return walk[((at % walk.length) + walk.length) % walk.length]!;
}

/** The frame of the idle of the human in `suit` at `time`; one whose light is out has stopped moving. */
export function humanRows(suit: number, time: number, slot: number, still: boolean): string[] {
  const skin = skinOf(suit);
  const { frames, fps } = PEOPLE[skin.kind];
  const at = still ? 0 : Math.floor(time * fps + slot * 1.7);
  return dress(frames[((at % frames.length) + frames.length) % frames.length]!, skin);
}
export const humanGlow = (suit: number) => glowOf(skinOf(suit));
/** The frame of the walk of the human in `suit`, `along` columns from anywhere. */
export const humanWalk = (suit: number, along: number) => dress(walkRows(PEOPLE[skinOf(suit).kind].walk, along), skinOf(suit));

/** The top left of the human in `suit` standing with their feet on row `ground`, and their hand. */
export function standing(suit: number, x: number, ground: number, rows: string[]): { top: number; hand: { x: number; y: number } } {
  const top = ground - rows.length;
  const [hx, hy] = HAND[skinOf(suit).kind];
  return { top, hand: { x: x + hx, y: top + hy } };
}

/**
 * A leader, as in ZE: a human who gave a Leader answer in the round lights themself up for the others to follow, and
 * their shots are a laser. Both are in the colour the Leader tier's answers are written in.
 */
export const LEADER_INK = tierNote(TIERS.rare);
const LEADER_RGB = [1, 3, 5].map((i) => parseInt(PALETTE[LEADER_INK]!.slice(i, i + 2), 16)) as [number, number, number];
/** Whether the answers of a round so far, as its triggers, have made a human its leader. */
export const isLeader = (triggers: { lit: boolean; rarity: number }[]) => triggers.some((one) => one.lit && tierOf(one.rarity) === tierOf(TIERS.rare));

/** A leader's glow around the human `rows` drawn at (x, y): an outline that breathes with `time`, and the light it throws. */
export function drawLeaderGlow(frame: Frame, rows: string[], x: number, y: number, time: number): Light[] {
  const solid = (i: number, j: number) => (rows[j]?.[i] ?? ".") !== ".";
  const wide = Math.max(...rows.map((row) => row.length));
  const breath = Math.sin(time * 3);
  const emit = frame.emit;
  frame.emit = Math.round(200 + 45 * breath);
  for (let j = -1; j <= rows.length; j++) {
    for (let i = -1; i <= wide; i++) {
      if (!solid(i, j) && (solid(i - 1, j) || solid(i + 1, j) || solid(i, j - 1) || solid(i, j + 1))) frame.put(x + i, y + j, LEADER_INK);
    }
  }
  frame.emit = emit;
  return [{ x: x + wide / 2, y: y + rows.length / 2, radius: 28, rgb: LEADER_RGB, strength: 0.24 + 0.06 * breath }];
}

/** The flashlight in the hand: its body, then the lens, which glows while it is on (red while its holder is called). */
export const FLASHLIGHT_ON = ["455w"];
export const FLASHLIGHT_OFF = ["4553"];
export const FLASHLIGHT_CALLED = ["455x"];

/**
 * The beam of a flashlight whose lens is at (x, y): a hot spot on the lens, then pools that widen and thin out ahead.
 * `power` (0 to 1) dims it, as panic does a lantern.
 */
export function beam(x: number, y: number, power: number): Light[] {
  const lights: Light[] = [{ x: x + 1, y, radius: 9, rgb: [235, 242, 255], strength: 0.55 * power }];
  for (let k = 0; k < 7; k++) {
    lights.push({ x: x + 10 + k * 15, y: y + k * 0.8, radius: 10 + k * 5, rgb: [215, 228, 255], strength: 0.3 * (1 - k / 8) * power });
  }
  return lights;
}
