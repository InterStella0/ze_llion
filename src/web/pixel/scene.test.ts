import { expect, test } from "bun:test";
import { createGame } from "../state";
import { Frame } from "./frame";
import { MAX_PLAYERS } from "../../shared/room";
import { SUITS } from "../../shared/suits";
import { Scene, approach, lobbyPlaces, nukeFlash, type Crew } from "./scene";
import { tierOf } from "./tiers";
import { SKINS, SUIT_COLORS } from "./skins";
import { humanRows, humanWalk } from "./people";
import { GATES, LEVEL } from "./themes/mars";

test("easing takes a share of the way, but never less than the least step, and never overshoots", () => {
  expect(approach(0, 100, 0.5, 10)).toBe(50);
  expect(approach(0, 100, 0.01, 10)).toBe(10);
  expect(approach(0, 4, 0.01, 10)).toBe(4);
  expect(approach(100, 0, 0.5, 10)).toBe(50);
});

test("when the turn passes, the camera travels to the next diver in three quarters of a second, then stays on them", () => {
  const frame = new Frame();
  frame.resize(320, 180);
  const scene = new Scene();
  const game = { ...createGame(), phase: "ask" as const, air: 30 };
  const menu = { items: [], choice: 0 };
  const crew = (turn: number): Crew[] =>
    [0, 2400].map((depth, slot) => ({ slot, suit: slot, name: `d${slot}`, lit: slot === turn, focus: slot === turn, depth, lamps: [{ depth, lit: true, rarity: 60 }] }));
  const run = (turn: number, seconds: number) => {
    scene.crew = crew(turn);
    for (let t = 0; t < seconds; t += 1 / 60) scene.draw(frame, game, menu, 1 / 60, t, false);
  };
  run(0, 0.5);
  expect(scene.depth).toBe(0);
  const lit = scene.lit;
  run(1, 0.6);
  expect(scene.depth).toBeGreaterThan(2000);
  expect(scene.depth).toBeLessThan(2400);
  run(1, 0.2);
  expect(scene.depth).toBe(2400);
  // Lamps already hung when a diver is first seen were reached long ago: they do not ring again.
  expect(scene.lit).toBe(lit);
});

test("a diver the host called blinks red, a third of a second on and one off, until they light their lantern", () => {
  const frame = new Frame();
  frame.resize(320, 180);
  const scene = new Scene();
  const reds = (diver: Partial<Crew>) => {
    scene.crew = [{ slot: 0, suit: 0, name: "ana", lit: false, focus: true, depth: 0, ...diver }];
    return scene.draw(frame, createGame(), { items: [], choice: 0 }, 1 / 60, 0, false).filter(({ rgb }) => rgb[0] === 210 && rgb[1] === 40).length;
  };
  expect(reds({ called: 0.1 })).toBe(1);
  expect(reds({ called: 0.5 })).toBe(0);
  expect(reds({ called: 0.7 })).toBe(1);
  expect(reds({ called: 0.1, lit: true })).toBe(0);
  expect(reds({})).toBe(0);
});

test("in a room every place along the boat is in view, from the narrowest frame to a wide one", () => {
  // An upright phone's frame is at least 144 wide; a diver is 21 wide, their line at its left.
  for (const width of [144, 146, 195, 240, 320, 480]) {
    const { gap, across } = lobbyPlaces(width);
    expect(gap).toBeLessThanOrEqual(64);
    for (let slot = 0; slot < MAX_PLAYERS; slot++) {
      const x = 84 + slot * gap - across;
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x + 21).toBeLessThanOrEqual(width);
    }
  }
});

test("every suit the game knows is a human in colours of its own, of the humans' width, with a colour that stands for it", () => {
  expect(SKINS).toHaveLength(SUITS);
  expect(SUIT_COLORS).toHaveLength(SUITS);
  for (let suit = 0; suit < SUITS; suit++) {
    for (const rows of [humanRows(suit, 0, 0, true), humanWalk(suit, 0)]) for (const row of rows) expect(row).toMatch(/^[.0-7tTmwrRoacvxgGl]{21}$/);
  }
  const looks = new Set(Array.from({ length: SUITS }, (_, suit) => humanRows(suit, 0, 0, true).join("\n")));
  expect(looks.size).toBe(SUITS);
});

test("a lamp burns as the tier its points reached, and a swarm's sum past a gem's burns as a gem", () => {
  expect([10, 30, 60, 85, 100].map(tierOf)).toEqual([0, 1, 2, 3, 4]);
  expect([40, 84, 115, 300].map(tierOf)).toEqual([1, 2, 4, 4]);
});

test("on a map the humans wait at the airlock's door until it opens after its switch, then go on, and climb with the floor", () => {
  const frame = new Frame();
  frame.resize(320, 180);
  const scene = new Scene();
  const game = { ...createGame(), phase: "ask" as const, air: 30, depth: 0 };
  const menu = { items: [], choice: 0 };
  // On a wide frame a human's middle is this far from the way in at a depth.
  const middle = (depth: number) => Math.round(50 * (Math.sqrt(depth + 2000) - Math.sqrt(2000))) + 182;
  const depthFor = (along: number) => ((along - 182) / 50 + Math.sqrt(2000)) ** 2 - 2000;
  let time = 0;
  const run = (seconds: number) => {
    for (let k = 0; k < seconds * 60; k++, time += 1 / 60) scene.draw(frame, game, menu, 1 / 60, time, false);
  };
  run(0.2);
  const door = GATES.find((gate) => gate.section === 4)!;
  game.depth = depthFor(door.stop + 60);
  run(door.wait);
  // Past the switch, and held at the door while it waits and opens.
  expect(middle(scene.depth)).toBe(door.stop);
  run(door.open + 0.1);
  run(2);
  expect(middle(scene.depth)).toBeGreaterThan(door.stop + 40);
  // The concrete tunnel and the airlock are a floor up, up the stairs.
  expect(scene.rise).toBe(LEVEL);
});

test("the nuke's white comes in fast, holds, and is gone in a few seconds", () => {
  expect(nukeFlash(-1)).toBe(0);
  expect(nukeFlash(0.15)).toBeCloseTo(0.5);
  expect(nukeFlash(0.5)).toBe(1);
  expect(nukeFlash(1.5)).toBeGreaterThan(0);
  expect(nukeFlash(1.5)).toBeLessThan(1);
  expect(nukeFlash(3)).toBe(0);
  expect(nukeFlash(Infinity)).toBe(0);
});
