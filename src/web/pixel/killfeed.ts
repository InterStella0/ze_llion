// All rights reserved, not under the AGPL: see ASSETS.md.
/**
 * The kill feed's icons, drawn by design/killfeed/killfeed.py, which renders them as they are here. Each is outlined in
 * colour 0, so it reads over any theme; the guns point right, from killer to victim.
 */
export const KILL_ICONS: Record<"skull" | "zombie" | "negev" | "ak47" | "headshot", string[]> = {
  // A death with no killer: a human by their own hand, or a zombie killed by the map as a round ends.
  skull: [
    ".0.........0.",
    "0c0.00000.0c0",
    "0cc0ccccc0cc0",
    ".0ccccccccc0.",
    "..0ccccccc0..",
    "..0c00c00c0..",
    "..0c00c00c0..",
    "..0ccc0ccc0..",
    "..00ccccc00..",
    ".0ccc0c0ccc0.",
    "0cc00.0.00cc0",
    "0c0.......0c0",
    ".0.........0.",
  ],
  // A zombie infects a human, who turns.
  zombie: [
    "....00........",
    "...0cc0.......",
    "..0cccc0......",
    "..0ccxc0......",
    "...0cc000000..",
    "..0ccccccccc0.",
    ".0ccccc00000..",
    ".0cccccccccc0.",
    ".0cccc000000..",
    ".0cccc0.......",
    "..0ccc0.......",
    "..0c0cc0......",
    ".0cc00cc0.....",
    ".0c0..0c0.....",
    "0cc0..0cc0....",
    ".00....00.....",
  ],
  // A human shoots a zombie with a Negev.
  negev: [
    "...............00000..................",
    "..............0ccccc0.............0...",
    ".00......000000c000c00000000000000c00.",
    "0cc000000cccccccccccccccccccccccccccc0",
    "0ccccccccccccccccccc6c6c6c6c6cc000000.",
    "0ccccccccccccccccccccccccccccc0.......",
    "0ccc00000cc0cccccc0000ccccccccc0......",
    "0cc0....0cc0c6666c0...000000000.......",
    "0c0....0cc00c6666c0...................",
    ".0.....0cc00cccccc0...................",
    "........00..000000....................",
  ],
  // A human shoots a zombie with an AK-47.
  ak47: [
    "............................0....",
    "..........000000000000000000c0...",
    ".00......0cccccccccccccccccccc00.",
    "0cc000000ccccccccccccccccccccccc0",
    "0ccccccccccccccccccccccccc000000.",
    "0cccccccc0cccccccc00000000.......",
    "0cccc0000ccc0ccc00...............",
    "0cc00...0ccc00ccc0...............",
    ".00....0ccc0..0ccc0..............",
    "........000....0ccc0.............",
    "................0cc0.............",
    ".................00..............",
  ],
  // Shown after the gun when the shot was to the head.
  headshot: [
    "....0000.......",
    "...0cccc0..0...",
    "..0cccccc00x00.",
    ".0ccccc000c00x0",
    ".0cccccc0.0.0x0",
    "0cccccccc0x0.0.",
    ".000ccccc00....",
    "0cccccccc0.....",
    ".0ccccccc0.....",
    "..0cccccc0.....",
    ".0ccccccc0.....",
    "..000cccc0.....",
    "....0cccc0.....",
    ".....0000......",
  ],
};
