import { expect, test } from "bun:test";
import { HUMANS_AT_START } from "../shared/types";
import { CATCH_SECONDS, FEED_SECONDS, bite, createCrowd, cull, humansLeft, lossOf, overrun, release, shown, slay, stillHuman, tickCrowd } from "./crowd";

test("a dive starts with 64 humans: the player, the names given once each, and bots for the rest", () => {
  const crowd = createCrowd(["a", "b", "a"]);
  expect(humansLeft(crowd)).toBe(HUMANS_AT_START);
  expect(crowd.all.slice(0, 3)).toEqual(["a", "b", "BOT 1"]);
});

test("the rarer the answer, the fewer humans it loses; a miss loses the most and the rarest none", () => {
  const losses = [0, 10, 30, 60, 85, 100].map((rarity) => lossOf(rarity, rarity > 0));
  expect(losses.toSorted((a, b) => b - a)).toEqual(losses);
  expect(losses.at(-1)).toBe(0);
});

test("the quicker a right answer, the fewer it loses: an Item Holder at once loses about as few as a Leader", () => {
  expect(lossOf(60, true, 1)).toBeLessThan(lossOf(60, true, 0.5));
  expect(lossOf(60, true, 0.5)).toBeLessThan(lossOf(60, true, 0));
  expect(lossOf(60, true, 1)).toBeLessThanOrEqual(lossOf(85, true));
  expect(lossOf(85, true, 0.5)).toBe(0);
  // A miss costs the same however long it took.
  expect(lossOf(0, false, 1)).toBe(lossOf(0, false));
});

test("a quick common answer loses well under half what a slow one does", () => {
  for (const rarity of [10, 30]) expect(lossOf(rarity, true, 0.85)).toBeLessThan(lossOf(rarity, true, 0) / 2);
});

test("those infected turn one after another in the feed, the first by no one, and the player is never among them", () => {
  const crowd = createCrowd();
  cull(crowd, 10, true, () => 0);
  const lost = Math.round((HUMANS_AT_START - 1) * lossOf(10, true));
  // Each is still standing until their line of the feed comes.
  expect(humansLeft(crowd)).toBe(HUMANS_AT_START);
  tickCrowd(crowd, 0.4, () => 0);
  expect(shown(crowd)).toHaveLength(1);
  expect(shown(crowd)[0]!.killer).toBeNull();
  for (let i = 0; i < 100; i++) tickCrowd(crowd, 0.1, () => 0);
  expect(crowd.alive.length + 1).toBe(HUMANS_AT_START - lost);
  expect(humansLeft(crowd)).toBe(HUMANS_AT_START - lost);
  expect(stillHuman(crowd)).toHaveLength(HUMANS_AT_START - 1 - lost);
  expect(crowd.zombies).toHaveLength(lost);
  // The feed has emptied, each line gone after its time.
  tickCrowd(crowd, FEED_SECONDS, () => 0);
  expect(crowd.feed).toEqual([]);
});

test("the rarest answers shoot zombies, but only once there are some", () => {
  const crowd = createCrowd();
  cull(crowd, 100, true, () => 0);
  tickCrowd(crowd, 1, () => 0);
  expect(shown(crowd)).toEqual([]);
  cull(crowd, 0, false, () => 0);
  cull(crowd, 100, true, () => 0);
  for (let i = 0; i < 200; i++) tickCrowd(crowd, 0.05, () => 0);
  const shots = crowd.feed.filter((kill) => !kill.infected && kill.age < FEED_SECONDS);
  expect(shots).toHaveLength(2);
  expect(shots.every((kill) => kill.headshot && crowd.zombies.includes(kill.victim) && crowd.alive.includes(kill.killer!))).toBe(true);
});

test("the zombies come from behind: the hindmost humans are infected first", () => {
  const crowd = createCrowd(["front", "middle", "back"]);
  const behind = crowd.alive.slice(-3);
  cull(crowd, 0, false);
  expect(crowd.doomed.slice(0, 3)).toEqual(behind.toReversed());
});

test("as the humans win, the map kills every zombie, those still to turn among them: a skull for each, with no killer", () => {
  const crowd = createCrowd();
  cull(crowd, 0, false, () => 0.1);
  tickCrowd(crowd, 2);
  const turned = crowd.zombies.length;
  cull(crowd, 0, false, () => 0.1);
  const all = turned + crowd.doomed.length;
  slay(crowd, 3, 1.5);
  // The last of those still to turn turns some 12 seconds on; the skulls come after.
  for (let t = 0; t < 20; t += 0.05) tickCrowd(crowd, 0.05);
  expect(crowd.slain).toHaveLength(all);
  expect(new Set(crowd.slain)).toEqual(new Set(crowd.zombies));
  // Still zombies, not humans again.
  expect(stillHuman(crowd).some((name) => crowd.slain.includes(name))).toBe(false);
});

test("the skulls come after the infections waiting, from the time given, and all within the time given", () => {
  const crowd = createCrowd();
  cull(crowd, 0, false, () => 0.1);
  slay(crowd, 0, 1.5);
  const skulls = crowd.feed.filter((kill) => kill.how === "skull");
  const infections = crowd.feed.filter((kill) => kill.infected);
  expect(skulls).toHaveLength(infections.length);
  expect(skulls[0]!.wait).toBeGreaterThan(infections.at(-1)!.wait);
  expect(skulls.at(-1)!.wait - skulls[0]!.wait).toBeLessThanOrEqual(1.5);
  const later = createCrowd();
  cull(later, 0, false, () => 0.1);
  for (let t = 0; t < 20; t += 0.05) tickCrowd(later, 0.05);
  slay(later, 6, 1.5);
  expect(later.feed.find((kill) => kill.how === "skull")!.wait).toBe(6);
});

test("with no zombies there is nobody to kill", () => {
  const crowd = createCrowd();
  slay(crowd, 0, 1.5);
  expect(crowd.feed).toHaveLength(0);
});

test("as the zombies win, every human left is infected, the hindmost first and the player last, after the lines already waiting", () => {
  const crowd = createCrowd();
  cull(crowd, 0, false, () => 0.1);
  const left = [...crowd.alive];
  overrun(crowd, 3, 1.2, "You");
  expect(crowd.alive).toHaveLength(0);
  expect(crowd.overrun).toEqual(left.toReversed());
  const lines = crowd.feed.filter((kill) => crowd.overrun.includes(kill.victim));
  expect(lines[0]!.wait).toBeGreaterThan(crowd.feed.filter((kill) => !crowd.overrun.includes(kill.victim) && kill.victim !== "You").at(-1)!.wait);
  // The player last of all: then no human is left.
  expect(crowd.feed.at(-1)!.victim).toBe("You");
  for (let t = 0; t < 30; t += 0.05) tickCrowd(crowd, 0.05);
  expect(humansLeft(crowd)).toBe(0);
  expect(stillHuman(crowd)).toHaveLength(0);
  expect(crowd.zombies).not.toContain("You");
});

test("on a map one infected turns only once a zombie reaches them, by that zombie, or at last without one", () => {
  const crowd = createCrowd();
  cull(crowd, 0, false, () => 0, true);
  const [first, second, third] = crowd.feed.filter((kill) => kill.infected);
  // Not before their time, and not at it either while no zombie has reached them.
  expect(bite(crowd, first!.victim, null)).toBe(false);
  tickCrowd(crowd, 1);
  expect(shown(crowd)).toEqual([]);
  expect(crowd.zombies).toEqual([]);
  expect(bite(crowd, first!.victim, null)).toBe(true);
  expect(shown(crowd).map((kill) => kill.victim)).toEqual([first!.victim]);
  expect(shown(crowd)[0]!.killer).toBeNull();
  // The newly turned bites the next.
  expect(bite(crowd, second!.victim, first!.victim)).toBe(true);
  expect(shown(crowd)[1]!.killer).toBe(first!.victim);
  // One no zombie reaches turns anyway, a while after their time.
  tickCrowd(crowd, third!.wait + CATCH_SECONDS - 0.1);
  expect(crowd.zombies).not.toContain(third!.victim);
  tickCrowd(crowd, 0.2);
  expect(crowd.zombies).toContain(third!.victim);
});

test("once nothing comes after the humans, those still chased turn at their time", () => {
  const crowd = createCrowd();
  cull(crowd, 0, false, () => 0, true);
  tickCrowd(crowd, 0.5);
  release(crowd);
  expect(crowd.zombies).toHaveLength(1);
  tickCrowd(crowd, 0.4);
  expect(crowd.zombies).toHaveLength(2);
});
