import type { Kill } from "../crowd";
import type { Frame } from "./frame";
import { FONTS, drawText, measure } from "./font";
import { KILL_ICONS } from "./killfeed";

/** A human's name in the feed, a zombie's, and the world's: as the art's preview draws them. */
const HUMAN = 7;
const ZOMBIE = 15;
/** The box behind each line. */
const BOX = 2;
/** How tall a line's box is, and how far one line is from the next. */
const LINE = 16;
export const FEED_PITCH = LINE + 2;
/** The most letters of a name shown; a longer one is cut, and ends in dots. */
const LETTERS = 14;
const GAP = 3;

type Piece = { text: string; color: number } | { icon: string[] };

/** A name cut to `letters`, ending in dots when it was cut. */
function cut(name: string, letters: number): string {
  const all = [...name];
  return all.length <= letters ? name : `${all.slice(0, Math.max(1, letters - 1)).join("").trimEnd()}...`;
}

function piecesOf(kill: Kill, letters: number): Piece[] {
  const victim = { text: cut(kill.victim, letters), color: ZOMBIE };
  if (kill.infected) {
    const icon = { icon: KILL_ICONS.zombie };
    return kill.killer === null ? [icon, victim] : [{ text: cut(kill.killer, letters), color: ZOMBIE }, icon, victim];
  }
  return [{ text: cut(kill.killer ?? "", letters), color: HUMAN }, { icon: KILL_ICONS[kill.how] }, ...(kill.headshot ? [{ icon: KILL_ICONS.headshot }] : []), victim];
}

const widthOf = (pieces: Piece[]) =>
  pieces.reduce((sum, piece) => sum + ("icon" in piece ? piece.icon[0]!.length : measure(FONTS.medium, piece.text)), 0) + GAP * (pieces.length - 1);

/**
 * The feed's lines, the newest at the bottom, each ending at `right` and none wider than `room`: names are cut shorter
 * where they must be. Returns the row under the last line.
 */
export function drawFeed(frame: Frame, kills: Kill[], right: number, top: number, room: number): number {
  const { medium } = FONTS;
  let y = top;
  for (const kill of kills) {
    let letters = LETTERS;
    let pieces = piecesOf(kill, letters);
    while (widthOf(pieces) + 6 > room && letters > 3) pieces = piecesOf(kill, --letters);
    const width = widthOf(pieces);
    let x = right - 3 - width;
    for (let j = 0; j < LINE; j++) for (let i = x - 3; i < right; i++) frame.put(i, y + j, BOX);
    for (const piece of pieces) {
      if ("icon" in piece) {
        frame.sprite(piece.icon, x, y + ((LINE - piece.icon.length) >> 1));
        x += piece.icon[0]!.length + GAP;
      } else {
        drawText(frame, medium, piece.text, x, y + ((LINE - medium.height) >> 1), piece.color);
        x += measure(medium, piece.text) + GAP;
      }
    }
    y += FEED_PITCH;
  }
  return y;
}
