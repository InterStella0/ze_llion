import type { Light } from "./frame";
import { HUMANS, type Human } from "./humans";

/**
 * On a map the players are humans, each holding a flashlight that throws its beam ahead, the way they go. Which human a
 * player is follows the suit they wear, until the wardrobe has humans of its own.
 */
export type HumanKind = keyof typeof HUMANS;
const KINDS = Object.keys(HUMANS) as HumanKind[];

export const humanOf = (suit: number): HumanKind => KINDS[((suit % KINDS.length) + KINDS.length) % KINDS.length]!;

/** Where each human's hand is, from the top left of their sprite: the flashlight is held there. */
const HAND: Record<HumanKind, [x: number, y: number]> = {
  armoured: [17, 13],
  hooded: [17, 13],
  shark: [16, 13],
  chrome: [20, 12],
};

/** Columns walked for each frame of a walk cycle: a stride is about 6, so the feet keep to the floor. */
export const STEP = 2;

/** The frame of a walk cycle (a human's or a zombie's) for one `along` columns from anywhere, either way. */
export function walkRows(walk: string[][], along: number): string[] {
  const at = Math.floor(along / STEP);
  return walk[((at % walk.length) + walk.length) % walk.length]!;
}

/** The frame of a human's idle at `time`; one whose light is out has stopped moving. */
export function humanRows(kind: HumanKind, time: number, slot: number, still: boolean): string[] {
  const human: Human = HUMANS[kind];
  const at = still ? 0 : Math.floor(time * human.fps + slot * 1.7);
  return human.frames[((at % human.frames.length) + human.frames.length) % human.frames.length]!;
}
export const humanGlow = (kind: HumanKind) => HUMANS[kind].glow;
/** The frame of a human's walk `along` columns from anywhere. */
export const humanWalk = (kind: HumanKind, along: number) => walkRows(HUMANS[kind].walk, along);

/** The top left of a human standing with their feet on row `ground`, and their hand. */
export function standing(kind: HumanKind, x: number, ground: number, rows: string[]): { top: number; hand: { x: number; y: number } } {
  const top = ground - rows.length;
  const [hx, hy] = HAND[kind];
  return { top, hand: { x: x + hx, y: top + hy } };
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
