import { expect, test } from "bun:test";
import { HUMANS_AT_START } from "../shared/types";
import { FEED_SECONDS, createCrowd, cull, humansLeft, lossOf, shown, stillHuman, tickCrowd } from "./crowd";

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
