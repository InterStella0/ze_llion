import type { Kill } from "../crowd";
import type { Frame } from "./frame";
import { FONTS, drawText, measure } from "./font";
import { SMALL_KILL_ICONS as KILL_ICONS } from "./killfeed";

/** A human's name in the feed, a zombie's, and the world's: as the art's preview draws them. */
const HUMAN = 7;
const ZOMBIE = 15;
/** The box behind each line. */
const BOX = 2;
/** How tall a line's box is (the words with their descenders, a pixel over and under), and how far one line is from the next. */
const LINE = 10;
export const FEED_PITCH = LINE + 1;
/** The most letters of a name shown; a longer one is cut, and ends in dots. */
const LETTERS = 12;
const GAP = 2;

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
  // One the map killed has no killer: the skull alone, then their name.
  if (kill.killer === null) return [{ icon: KILL_ICONS[kill.how] }, victim];
  return [{ text: cut(kill.killer, letters), color: HUMAN }, { icon: KILL_ICONS[kill.how] }, ...(kill.headshot ? [{ icon: KILL_ICONS.headshot }] : []), victim];
}

const widthOf = (pieces: Piece[]) =>
  pieces.reduce((sum, piece) => sum + ("icon" in piece ? piece.icon[0]!.length : measure(FONTS.tiny, piece.text)), 0) + GAP * (pieces.length - 1);

/**
 * The newest of `kills` that fit between `top` and `bottom`, the newest at the bottom, each ending at `right` and none
 * wider than `room`: names are cut shorter where they must be. Returns the row of the highest line drawn.
 */
export function drawFeed(frame: Frame, kills: Kill[], right: number, top: number, bottom: number, room: number): number {
  const { tiny } = FONTS;
  const lines = Math.max(0, Math.floor((bottom - top + 1) / FEED_PITCH));
  const drawn = lines ? kills.slice(-lines) : [];
  const first = bottom + 1 - drawn.length * FEED_PITCH + 1;
  let y = first;
  for (const kill of drawn) {
    let letters = LETTERS;
    let pieces = piecesOf(kill, letters);
    while (widthOf(pieces) + 6 > room && letters > 3) pieces = piecesOf(kill, --letters);
    const width = widthOf(pieces);
    let x = right - 2 - width;
    for (let j = 0; j < LINE; j++) for (let i = x - 2; i < right; i++) frame.put(i, y + j, BOX);
    for (const piece of pieces) {
      if ("icon" in piece) {
        frame.sprite(piece.icon, x, y + ((LINE - piece.icon.length) >> 1));
        x += piece.icon[0]!.length + GAP;
      } else {
        drawText(frame, tiny, piece.text, x, y + 1, piece.color);
        x += measure(tiny, piece.text) + GAP;
      }
    }
    y += FEED_PITCH;
  }
  return first;
}
