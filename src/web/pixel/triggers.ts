import type { Frame } from "./frame";
import { tierOf } from "./tiers";

/**
 * Placeholder art for a trigger: the button a ZE map is pushed forward with, one per prompt. A right answer presses it
 * and its light shows the answer's tier; a missed prompt leaves it unpressed and dark. The real art replaces these rows.
 *
 * A panel is 5 by 6: a light on top, the button under it. `L` stands for the tier's light colour.
 */
const PRESSED = ["56665", "5LLL5", "56665", "53335", "53L35", "56665"];
export const TRIGGER_UNPRESSED = ["56665", "53335", "56665", "5rRr5", "5rRr5", "56665"];
/** A small panel, 3 by 4, for a room's rows on a wide screen. */
const SMALL_PRESSED = ["565", "5L5", "535", "555"];
export const SMALL_TRIGGER_UNPRESSED = ["565", "535", "5R5", "555"];
/** A player's own trigger in a room before a round: pressed when they are ready, a little paler unpressed so it reads on the dark. */
export const TRIGGER_READY = { rows: PRESSED.map((row) => row.replaceAll("L", "a")), glow: "a" };
export const TRIGGER_NOT_READY = { rows: TRIGGER_UNPRESSED.map((row) => row.replace(/[rR356]/g, (char) => ({ r: "R", R: "o", "3": "4", "5": "6", "6": "7" })[char]!)) };

/** By tier, from common to Solo: the sprite character of the light and the colour it throws. */
const LIGHTS: { char: string; rgb: [number, number, number] }[] = [
  { char: "o", rgb: [200, 95, 40] },
  { char: "a", rgb: [255, 140, 60] },
  { char: "c", rgb: [235, 170, 100] },
  { char: "T", rgb: [45, 180, 150] },
  { char: "m", rgb: [90, 200, 175] },
];
/** Where a rare trigger glints beside its panel, and the sparks a Solo one adds, from the panel's corner. */
const RAYS = [[-2, 1], [6, 1]];
const SPARKS = [[-1, 0], [5, 0], [-1, 3], [5, 3]];

/** The colour of the light a trigger pressed with `rarity` gives. */
export const triggerLight = (rarity: number) => LIGHTS[tierOf(rarity)]!.rgb;

/** A pressed trigger, small or full, its light coloured by the tier of `rarity`. */
export const pressedTrigger = (rarity: number, small = false) => {
  const char = LIGHTS[tierOf(rarity)]!.char;
  return { rows: (small ? SMALL_PRESSED : PRESSED).map((row) => row.replaceAll("L", char)), glow: char };
};

/**
 * A pressed trigger, its corner at (x, y), glowing as `frame.emit` says. A Solo one's sparks come and go with `time`.
 * One that flickers keeps its colour but gives no glow for the moment.
 */
export function drawPressedTrigger(frame: Frame, rarity: number, x: number, y: number, time: number, flickers = false) {
  const tier = tierOf(rarity);
  const { rows, glow } = pressedTrigger(rarity);
  frame.sprite(rows, x, y, flickers ? "" : glow);
  if (flickers) return;
  const emit = frame.emit;
  frame.emit = (emit || 255) >> 1;
  if (tier >= 3) for (const [dx, dy] of RAYS) frame.put(x + dx!, y + dy!, tier === 4 ? 11 : 10);
  if (tier === 4) SPARKS.forEach(([dx, dy], i) => Math.sin(time * 2.6 + i * 1.7) > -0.2 && frame.put(x + dx!, y + dy!, 11));
  frame.emit = emit;
}
