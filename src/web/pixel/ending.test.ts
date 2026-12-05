import { expect, spyOn, test } from "bun:test";
import { createGame } from "../state";
import { Ending, sharedText, type RoomLog } from "./ending";
import { Frame } from "./frame";

const frame = (width: number, height: number) => {
  const made = new Frame();
  made.resize(width, height);
  return made;
};
const WIDE = frame(320, 180);
const PHONE = frame(195, 422);
const SMALL_PHONE = frame(150, 320);

/** A single player's dive of ten prompts, the third and eighth lost to the air, the fifth the rarest. */
function dive() {
  const rarities = [70, 22, 0, 38, 92, 8, 85, 0, 45, 20];
  return {
    ...createGame(),
    phase: "done" as const,
    prompts: rarities.map((_, i) => ({ id: `p${i}`, text: `prompt ${i}`, pack: "Geography" })),
    results: rarities.map((rarity) => ({ answer: rarity ? "an answer" : "", rarity, correct: rarity > 0 })),
  };
}

test("the focus starts on the rarest lamp, and Left and Right stop at the ends", () => {
  const ending = new Ending(dive());
  expect(ending.focus).toEqual({ line: 0, lamp: 4 });
  expect(ending.focused?.rarity).toBe(92);
  for (let i = 0; i < 9; i++) ending.move("right", WIDE);
  expect(ending.focus).toEqual({ line: 0, lamp: 9 });
  expect(ending.move("right", WIDE)).toBe(false);
});

test("on a wide screen Down goes from the lamps to the line back and round to the lamps", () => {
  const ending = new Ending(dive());
  ending.move("down", WIDE);
  expect(ending.focus).toBe("back");
  // The line back keeps the details of the lamp last in focus.
  expect(ending.focused?.rarity).toBe(92);
  ending.move("down", WIDE);
  expect(ending.focus).toEqual({ line: 0, lamp: 0 });
  ending.move("up", WIDE);
  expect(ending.focus).toBe("back");
});

test("on a phone the lamps hang in rows of five, and Down keeps the column", () => {
  const ending = new Ending(dive());
  ending.move("left", PHONE);
  ending.move("left", PHONE);
  expect(ending.focus).toEqual({ line: 0, lamp: 2 });
  ending.move("down", PHONE);
  expect(ending.focus).toEqual({ line: 0, lamp: 7 });
  ending.move("down", PHONE);
  expect(ending.focus).toBe("back");
});

test("a dive with nothing asked has only the line back, and no details", () => {
  const ending = new Ending({ ...createGame(), phase: "done" });
  expect(ending.focus).toBe("back");
  expect(ending.focused).toBeNull();
});

test("in a room the rows go by place, and the focus starts in the row of the diver followed", () => {
  const diver = (id: number, place: number, rarities: number[]): RoomLog["divers"][number] => ({
    id, place, name: `d${id}`, suit: 0, depth: 0, won: place === 1, points: 0, outAt: null,
    lamps: rarities.map((rarity) => ({ depth: 0, lit: rarity > 0, rarity })),
    said: rarities.map((rarity) => ({ prompt: "p", answer: rarity ? "a" : null, rarity })),
  });
  const log: RoomLog = { mode: "deepest", divers: [diver(1, 2, [10, 50]), diver(2, 1, [30, 0, 90])] };
  const ending = new Ending(log, 1);
  expect(ending.focus).toEqual({ line: 1, lamp: 1 });
  ending.move("up", WIDE);
  expect(ending.focus).toEqual({ line: 0, lamp: 1 });
  ending.move("right", WIDE);
  ending.move("right", WIDE);
  ending.move("down", WIDE);
  expect(ending.focus).toEqual({ line: 1, lamp: 1 });
});

test("the suits a dive unlocked come after its lamps, once, with the focus on the first", () => {
  const wardrobe = { worn: 0, wear(suit: number) { this.worn = suit; } };
  expect(new Ending(dive()).unveil(0)).toBe(false);
  const ending = new Ending(dive(), undefined, [10, 13], wardrobe);
  expect(ending.unveil(0)).toBe(true);
  expect(ending.focus).toEqual({ suit: 10 });
  ending.move("right", WIDE);
  expect(ending.focus).toEqual({ suit: 13 });
  expect(ending.move("right", WIDE)).toBe(false);
  expect(ending.enter()).toBe(true);
  expect(wardrobe.worn).toBe(13);
  ending.move("down", WIDE);
  expect(ending.focus).toBe("back");
  expect(ending.enter()).toBe(false);
  expect(ending.unveil(1)).toBe(false);
});

/** The player's scored daily dive: the dive above with its rarities made the tiers' points. */
function daily() {
  const points = [60, 30, 0, 30, 100, 10, 85, 0, 60, 10];
  const made = dive();
  return {
    ...made,
    depth: 3850,
    daily: { day: "2026-12-04", number: 11, scored: true, depth: null, streak: 3 },
    results: points.map((rarity) => ({ answer: rarity ? "an answer" : "", rarity, correct: rarity > 0 })),
  };
}

test("a scored daily dive's line that shares stands left of the line back where both fit, and over it where not", () => {
  const wide = new Ending(daily());
  wide.move("down", WIDE);
  expect(wide.focus).toBe("back");
  wide.move("left", WIDE);
  expect(wide.focus).toBe("share");
  expect(wide.move("left", WIDE)).toBe(false);
  wide.move("down", WIDE);
  expect(wide.focus).toEqual({ line: 0, lamp: 0 });

  const phone = new Ending(daily());
  phone.move("down", SMALL_PHONE);
  phone.move("down", SMALL_PHONE);
  expect(phone.focus).toBe("share");
  phone.move("down", SMALL_PHONE);
  expect(phone.focus).toBe("back");
  phone.move("up", SMALL_PHONE);
  expect(phone.focus).toBe("share");
});

test("only the scored daily dive has a line that shares", () => {
  const replay = new Ending({ ...daily(), daily: { ...daily().daily, scored: false } });
  replay.move("down", WIDE);
  expect(replay.move("left", WIDE)).toBe(false);
  expect(replay.focus).toBe("back");
});

test("the copied result has a square for each lamp, by its tier", () => {
  expect(sharedText(daily(), "zellion.example").split("\n")).toEqual([
    "ze_llion ~ daily round #11",
    "3,850\u00a0m ~ ze_mars_escape_p",
    "🟨🟧⬛🟧💎🟫🟩⬛🟨🟫",
    "zellion.example",
  ]);
});

test("the banner and the lamps fit on every screen, whichever side won", () => {
  const won = dive();
  const lost = { ...dive(), crowd: { ...dive().crowd, alive: [] } };
  for (const log of [won, lost]) {
    for (const size of [WIDE, PHONE, SMALL_PHONE]) {
      const ending = new Ending(log);
      expect(() => ending.draw(size, [], 10, 10)).not.toThrow();
      // The words all stay on the frame.
      for (let y = 0; y < size.height; y++) if (ending.wordsTo[y]! >= 0) expect(ending.wordsTo[y]!).toBeLessThanOrEqual(size.width + 2);
    }
  }
});

test("the winner is called once, as the title saying so shows, and not before", () => {
  const won = dive();
  const lost = { ...dive(), crowd: { ...dive().crowd, alive: [] } };
  for (const [log, side] of [[won, "humans"], [lost, "zombies"]] as const) {
    const ending = new Ending(log);
    const calls: string[] = [];
    ending.won = (one) => calls.push(one);
    ending.draw(WIDE, [], 0, 0);
    expect(calls).toEqual([]);
    ending.draw(WIDE, [], 10, 10);
    ending.draw(WIDE, [], 11, 11);
    expect(calls).toEqual([side]);
  }
});

test("the picture of a daily dive's result is drawn once, and makes no picture of its own", () => {
  const real = Ending.prototype.draw;
  let draws = 0;
  const draw = spyOn(Ending.prototype, "draw").mockImplementation(function (this: Ending, ...args) {
    // A picture that made its own picture would recurse until the stack ran out: stop it well before.
    if (++draws > 10) throw new Error("the picture drew itself again");
    return real.apply(this, args);
  });
  try {
    new Ending({ ...daily(), daily: { ...daily().daily, beaten: 0.4 } }).draw(WIDE, [], 5, 0);
    expect(draws).toBe(2);
  } finally {
    draw.mockRestore();
  }
});
