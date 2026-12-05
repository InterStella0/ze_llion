import { expect, test } from "bun:test";
import { HELD, MOST_CHASERS, REACH, chasersFor, deathFade, join, pursue, zombieOf, type Pursuit, type PursuitState } from "./pursuit";

const state = (over: Partial<PursuitState>): PursuitState => ({ round: 0, phase: "ask", close: 0, t: 0, correct: false, rarity: 0, size: 3, zombies: [], rear: 100, off: -30, ...over });
const front = (p: Pursuit) => Math.max(...p.chasers.map((one) => one.col));

test("the zombies come in from off the left and reach the rear as the air runs out", () => {
  let p = pursue(null, state({}));
  expect(p.chasers).toHaveLength(3);
  expect(front(p)).toBe(-30);
  p = pursue(p, state({ close: 0.5 }));
  expect(front(p)).toBeGreaterThan(-30);
  expect(front(p)).toBeLessThan(100 - REACH);
  p = pursue(p, state({ close: 1 }));
  expect(front(p)).toBe(100 - REACH);
});

test("they never go back: after a right answer they follow the humans as they run on, held off", () => {
  let p = pursue(null, state({ close: 1 }));
  const caught = front(p);
  for (let t = 0; t < 5; t += 0.1) {
    p = pursue(p, state({ phase: "verdict", t, correct: true, rarity: 40 }));
    expect(front(p)).toBeGreaterThanOrEqual(caught);
  }
  // The humans ran on 200 columns: they follow, short of where they came at a miss.
  for (let t = 0; t < 30; t += 0.1) p = pursue(p, state({ phase: "verdict", t, correct: true, rarity: 40, rear: 300 }));
  expect(front(p)).toBe(300 - REACH - HELD);
  // At the next prompt they come on from there.
  p = pursue(p, state({ round: 1, close: 0 }));
  expect(front(p)).toBe(300 - REACH - HELD);
});

test("only the rarest answers kill, and those shot are gone by the next prompt, which brings more as more have turned", () => {
  let common = pursue(null, state({ close: 1 }));
  common = pursue(common, state({ phase: "verdict", t: 3, correct: true, rarity: 10 }));
  expect(common.chasers.filter((one) => one.dies !== null)).toHaveLength(0);
  let p = pursue(null, state({ close: 1 }));
  p = pursue(p, state({ phase: "verdict", t: 3, correct: true, rarity: 100 }));
  const dead = p.chasers.filter((one) => one.dies !== null);
  expect(dead).toHaveLength(2);
  expect(dead.every((one) => deathFade(one, 3, "verdict") === 1)).toBe(true);
  p = pursue(p, state({ round: 1, size: chasersFor(20) }));
  expect(p.chasers.every((one) => one.dies === null)).toBe(true);
  expect(p.chasers).toHaveLength(chasersFor(20));
});

test("a miss lets them catch the humans", () => {
  let p = pursue(null, state({ close: 0.5 }));
  p = pursue(p, state({ phase: "verdict", t: 3, correct: false }));
  expect(front(p)).toBe(100 - REACH);
});

test("the newly turned join them where they turned, while there is room", () => {
  const p = pursue(null, state({}));
  expect(join(p, 90, "ana")).toBe(true);
  expect(p.chasers.at(-1)!.kind).toBe(zombieOf("ana"));
  expect(front(p)).toBe(90);
  while (p.chasers.length < MOST_CHASERS) join(p, 80, "ben");
  expect(join(p, 80, "cal")).toBe(false);
});

test("the players who have turned come after the humans as themselves, each always the same zombie, of every kind", () => {
  const p = pursue(null, state({ size: 3, zombies: ["ana", "ben"] }));
  expect(p.chasers.map((one) => one.name)).toEqual(["ana", "ben", null]);
  expect(p.chasers[0]!.kind).toBe(zombieOf("ana"));
  const kinds = new Set(Array.from({ length: 64 }, (_, i) => zombieOf(`player ${i}`)));
  expect(kinds.size).toBe(6);
});
