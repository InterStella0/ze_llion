import { createGame } from "../../src/web/state";
import { FONTS, drawText } from "../../src/web/pixel/font";
import type { Frame, Light } from "../../src/web/pixel/frame";
import { Scene } from "../../src/web/pixel/scene";
import { en } from "../../src/shared/words/en";

/** Deep enough for the anglerfish, the eyes and the squid, which all live here. */
const DEPTH = 1800;
type Placed = Scene["ambient"]["creatures"][number];

/** The sea at DEPTH, let settle, with `creatures` put where they are wanted for the last frame. */
function sea(frame: Frame, creatures: Placed[], diver: boolean): Light[] {
  const game = createGame();
  game.depth = DEPTH;
  const scene = new Scene();
  scene.depth = game.depth;
  scene.hush = [0, frame.height];
  if (!diver) scene.crew = [];
  // The title phase, covered, draws the world without a word of the game's own.
  for (let i = 0; i < 3; i++) scene.draw(frame, game, { items: [], choice: 0 }, 1, 10 + i, true);
  scene.ambient.creatures = creatures;
  // A step too short to move anything from where it was put.
  return scene.draw(frame, game, { items: [], choice: 0 }, 0.001, 13, true);
}

/** The card on Discord's list of Activities: the link preview's diver and title, with an anglerfish under the title. */
export function drawCover(frame: Frame): Light[] {
  const lights = sea(frame, [{ kind: "angler", x: 196, y: 102, age: 2, life: 99, scale: 1, rest: 196, turned: false, flick: 0 }], true);
  frame.emit = 110;
  drawText(frame, FONTS.huge, "ZE_LLION", 122, 46, (row) => (row < 8 ? 16 : row < 22 ? 15 : 14));
  frame.emit = 0;
  drawText(frame, FONTS.tiny, en.title.tagline, 122, 46 + FONTS.huge.height + 6, 6);
  return lights;
}

/** Behind ze_llion's tile when a call shows everyone in a grid: life at the edges, and the middle left for Discord's buttons. */
export function drawBackground(frame: Frame): Light[] {
  return sea(
    frame,
    [
      { kind: "angler", x: 204, y: 106, age: 2, life: 99, scale: 1, rest: 204, turned: false, flick: 0 },
      { kind: "squid", x: 56, y: 78, age: 1, turned: false, flick: 0 },
      { kind: "eyes", x: 228, y: 18, age: 2, life: 99, gap: 3, turned: false, flick: 0 },
    ],
    false,
  );
}

/** The bot's profile banner, whose bottom left the bot's icon covers, over the wall. */
export function drawBanner(frame: Frame): Light[] {
  const lights = sea(
    frame,
    [
      { kind: "eyes", x: 160, y: 8, age: 2, life: 99, gap: 3, turned: false, flick: 0 },
      { kind: "angler", x: 118, y: 37, age: 2, life: 99, scale: 1, rest: 118, turned: false, flick: 0 },
    ],
    false,
  );
  frame.emit = 110;
  drawText(frame, FONTS.large, "ZE_LLION", 56, 11, (row) => (row < 4 ? 16 : row < 11 ? 15 : 14));
  frame.emit = 0;
  drawText(frame, FONTS.tiny, en.title.tagline, 56, 11 + FONTS.large.height + 4, 6);
  return lights;
}
