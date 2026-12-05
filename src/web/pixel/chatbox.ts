import { CHAT_SECONDS, type ChatLine } from "../chat";
import type { Frame } from "./frame";
import { FONTS, drawText, measure, wrap } from "./font";

/** A human's name, a zombie's (as the kill feed has them), the map's, and what is said. */
const HUMAN = 7;
const ZOMBIE = 15;
const MAP = 21;
const SAID = 16;
const BOX = 2;
/** How far one row of words is from the next, and the box's margin around them. */
const PITCH = 10;
/** A line fades out over its last this many seconds. */
const FADE = 1;

/**
 * The newest of `lines`, the newest at the bottom, above `bottom` and no higher than `top`, from `x`, none wider than
 * `room`: "Name : words", the name in its side's colour, a long line running on under the name. A line about to go is drawn
 * dimmer. Returns the row of the highest drawn, or `bottom` + 1 with none.
 */
export function drawChat(frame: Frame, lines: ChatLine[], console: string, x: number, top: number, bottom: number, room: number): number {
  const { tiny } = FONTS;
  let y = bottom + 1;
  for (const line of lines.toReversed()) {
    const name = `${line.name ?? console} : `;
    const nameWidth = measure(tiny, name);
    // The words start after the name, as many whole words as fit there; the rest run on under it, the whole width.
    const words = line.text.split(" ");
    let first = "";
    while (words.length && measure(tiny, first ? `${first} ${words[0]}` : words[0]!) <= room - 4 - nameWidth) first = first ? `${first} ${words.shift()}` : words.shift()!;
    const rows = [{ text: first, from: x + nameWidth }, ...(words.length ? wrap(tiny, words.join(" "), room - 4) : []).map((text) => ({ text, from: x }))];
    const tall = rows.length * PITCH;
    if (y - tall < top) break;
    y -= tall;
    const dim = line.age > CHAT_SECONDS - FADE;
    const width = Math.max(...rows.map((row) => row.from - x + measure(tiny, row.text)));
    for (let j = 0; j < tall; j++) for (let i = x - 2; i < x + width + 2; i++) frame.put(i, y + j, BOX);
    const color = line.name === null ? MAP : line.side === "zombie" ? ZOMBIE : HUMAN;
    drawText(frame, tiny, name, x, y + 1, dim ? 5 : color);
    rows.forEach((row, i) => drawText(frame, tiny, row.text, row.from, y + 1 + i * PITCH, dim ? 5 : line.name === null ? MAP : SAID));
    y -= 1;
  }
  return y;
}
