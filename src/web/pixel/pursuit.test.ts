import { expect, test } from "bun:test";
import { BHOP, BITE, HELD, HOP_SECONDS, MOST_CHASERS, REACH, chasersFor, deathFade, join, liftOf, pursue, zombieOf, type Pursuit, type PursuitState } from "./pursuit";

const state = (over: Partial<PursuitState>): PursuitState => ({ round: 0, phase: "ask", close: 0, t: 0, correct: false, rarity: 0, size: 3, zombies: [], rear: 100, off: -30, prey: [], dt: 0, ...over });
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

test("no one turns without a zombie on them: the nearest goes for them and bites once it is there and they are due", () => {
  let p = pursue(null, state({ close: 1 }));
  const victim = { name: "ana", col: 100, wait: 0.5 };
  const bitten: string[] = [];
  let reached = Infinity;
  for (let t = 0; t < 3; t += 1 / 60) {
    const wait = victim.wait - t;
    p = pursue(p, state({ close: 1, prey: [{ ...victim, wait }], dt: 1 / 60 }));
    if (front(p) >= victim.col - BITE && reached === Infinity) reached = t;
    bitten.push(...p.bites.map((one) => one.victim));
    if (bitten.length) break;
  }
  expect(bitten).toEqual(["ana"]);
  // It is never bitten before its time.
  expect(reached).toBeLessThanOrEqual(0.5 + 1 / 60);
  expect(front(p)).toBe(victim.col - BITE);
});

test("one far behind sets off at once and bunny hops, faster each hop, and lands once it stops", () => {
  let p = pursue(null, state({}));
  const far = { name: "ana", col: 400, wait: 0.35 };
  const lifts: number[] = [];
  let hopped = 0;
  for (let t = 0; t < 10 && !p.bites.length; t += 1 / 60) {
    p = pursue(p, state({ prey: [{ ...far, wait: far.wait - t }], dt: 1 / 60 }));
    const one = p.chasers.toSorted((a, b) => b.col - a.col)[0]!;
    lifts.push(liftOf(one));
    hopped = Math.max(hopped, one.hops);
  }
  expect(p.bites).toEqual([{ victim: "ana", by: null }]);
  expect(Math.max(...lifts)).toBeGreaterThan(0);
  // Hop after hop, straight off the floor again.
  expect(hopped).toBeGreaterThan(1);
  for (let t = 0; t < HOP_SECONDS * 2; t += 1 / 60) p = pursue(p, state({ dt: 1 / 60 }));
  expect(p.chasers.every((one) => liftOf(one) === 0 && one.hop === null)).toBe(true);
});

test("one near enough waits to set off so as to reach them on time, and they turn in order", () => {
  let p = pursue(null, state({ close: 1 }));
  const prey = [
    { name: "ana", col: 100, wait: 2 },
    { name: "ben", col: 110, wait: 2.35 },
  ];
  p = pursue(p, state({ close: 1, prey, dt: 1 / 60 }));
  // From the rear, 14 columns off, it needs a fraction of a second: not yet.
  expect(p.chasers.some((one) => one.prey !== null)).toBe(false);
  const order: string[] = [];
  for (let t = 0; t < 4 && order.length < 2; t += 1 / 60) {
    const left = prey.filter((one) => !order.includes(one.name)).map((one) => ({ ...one, wait: one.wait - t }));
    p = pursue(p, state({ close: 1, prey: left, dt: 1 / 60 }));
    for (const { victim } of p.bites) {
      order.push(victim);
      join(p, prey.find((one) => one.name === victim)!.col, victim);
    }
  }
  expect(order).toEqual(["ana", "ben"]);
  expect(BHOP).toBeGreaterThan(0);
});
