// All rights reserved, not under the AGPL: see ASSETS.md.
import type { Frame } from "./frame";

/** The settings: three sliders, each with its knob. */
const SLIDERS = [
  "..........", ".77.......", "6776666666", ".77...77..", "6666667766",
  "...77.77..", "6667766666", "...77.....", "..........", "..........",
];

/** The admin's panel: a shield with a cross on it. */
const SHIELD = [
  ".66666666.", ".6......6.", ".6..66..6.", ".6.6666.6.", ".6..66..6.",
  ".6......6.", "..6....6..", "...6..6...", "....66....", "..........",
];

/** A new version to load: an arrow down into a tray, in amber so it is noticed. */
const DOWNLOAD = [
  "....aa....", "....aa....", "....aa....", ".a..aa..a.", "..a.aa.a..",
  "...aaaa...", "....aa....", "..........", "a........a", "aaaaaaaaaa",
];

/** Every icon is this many pixels square, and they stand in a row along the top right of the frame, slot 0 rightmost. */
const ICON = 10;
const TOP = 4;
const RIGHT = 5;
const GAP = 5;

const leftOf = (frame: Frame, slot: number) => frame.width - RIGHT - ICON - slot * (ICON + GAP);

/** Under the pointer an icon is drawn all in the colour of the focus. */
function draw(frame: Frame, rows: string[], slot: number, hover: boolean, glow?: string) {
  const shown = hover ? rows.map((row) => row.replace(/[^.]/g, "c")) : rows;
  frame.sprite(shown, leftOf(frame, slot), TOP, hover ? "c" : glow);
}

/** Whether a press at (x, y) is on the icon in `slot`: each takes in its gap for a fingertip, and slot 0 runs on to the frame's edges. */
export function overIcon(frame: Frame, x: number, y: number, slot: number): boolean {
  const from = leftOf(frame, slot) - 3;
  if (y >= TOP + ICON + 4 || x < from) return false;
  return slot === 0 || x < from + ICON + GAP;
}

export const drawCog = (frame: Frame, hover: boolean) => draw(frame, SLIDERS, 0, hover);
export const drawAdmin = (frame: Frame, hover: boolean) => draw(frame, SHIELD, 1, hover);
export const drawUpdate = (frame: Frame, slot: number, hover: boolean) => draw(frame, DOWNLOAD, slot, hover, "a");
