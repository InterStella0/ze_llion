import { expect, test } from "bun:test";
import { BHOP, BITE, HELD, HOP_SECONDS, LINE, MOST_CHASERS, REACH, chasersFor, deathFade, join, liftOf, pursue, zombieOf, type Pursuit, type PursuitState } from "./pursuit";

const state = (over: Partial<PursuitState>): PursuitState => ({ round: 0, phase: "ask", gap: 1, t: 0, correct: false, rarity: 0, size: 3, zombies: [], rear: 100, off: -30, prey: [], dt: 0, ...over });
const front = (p: Pursuit) => Math.max(...p.chasers.map((one) => one.col));
/** `seconds` of frames of the same state. */
const run = (p: Pursuit | null, over: Partial<PursuitState>, seconds = 3) => {
  let q = pursue(p, state(over));
  for (let t = 0; t < seconds; t += 1 / 60) q = pursue(q, state({ ...over, dt: 1 / 60 }));
  return q;
};

test("the zombies come in from off the left to the humans' line of fire, are held there, and push in as the gap closes", () => {
  let p = pursue(null, state({}));
  expect(p.chasers).toHaveLength(3);
  expect(front(p)).toBe(-30);
  // Far off, they bunny hop in.
  p = run(p, {}, 0.3);
  expect(p.chasers.some((one) => one.hop !== null)).toBe(true);
  p = run(p, {});
  expect(front(p)).toBeCloseTo(100 - REACH - LINE, 0);
  expect(p.chasers.every((one) => !one.moving)).toBe(true);
  p = run(p, { gap: 0.5 });
  expect(front(p)).toBeCloseTo(100 - REACH - LINE / 2, 0);
  p = run(p, { gap: 0 });
  expect(front(p)).toBeCloseTo(100 - REACH, 0);
});

test("a volley knocks them all back off the humans, quick at first, without walking or hopping, and they push in again", () => {
  let p = run(null, { gap: 0 });
  join(p, 95, "ana");
  const was = p.chasers.map((one) => one.col);
  p = run(p, { gap: 1 }, 0.15);
  p.chasers.forEach((one, i) => {
    expect(one.col).toBeLessThan(was[i]!);
    expect(one.knocked).toBe(true);
    expect(one.moving).toBe(false);
  });
  // Half of the way back in a tenth of a second or so.
  expect(front(p)).toBeLessThan(95 - (95 - (100 - REACH - LINE)) / 2);
  p = run(p, { gap: 1 });
  expect(front(p)).toBeCloseTo(100 - REACH - LINE, 0);
  expect(p.chasers.every((one) => liftOf(one) === 0)).toBe(true);
  p = run(p, { gap: 0.5 }, 0.2);
  expect(p.chasers.some((one) => one.moving)).toBe(true);
});

test("after a right answer they are shot back off the humans, then follow them as they run on, held off", () => {
  let p = run(null, { gap: 0 });
  const caught = front(p);
  p = run(p, { phase: "verdict", t: 0, correct: true, rarity: 40 }, 1);
  expect(front(p)).toBeLessThan(caught);
  expect(front(p)).toBeCloseTo(100 - REACH - HELD, 0);
  // The humans ran on 200 columns: they follow, short of where they came at a miss.
  for (let t = 0; t < 30; t += 0.1) p = pursue(p, state({ phase: "verdict", t, correct: true, rarity: 40, rear: 300, dt: 0.1 }));
  expect(front(p)).toBeCloseTo(300 - REACH - HELD, 0);
  // At the next prompt they come on from there to the line of fire.
  p = run(p, { round: 1, rear: 300 });
  expect(front(p)).toBeCloseTo(300 - REACH - LINE, 0);
});

test("only the rarest answers kill, and those shot are gone by the next prompt, which brings more as more have turned", () => {
  let common = run(null, { gap: 0 });
  common = pursue(common, state({ phase: "verdict", t: 3, correct: true, rarity: 10 }));
  expect(common.chasers.filter((one) => one.dies !== null)).toHaveLength(0);
  let p = run(null, { gap: 0 });
  p = pursue(p, state({ phase: "verdict", t: 3, correct: true, rarity: 100 }));
  const dead = p.chasers.filter((one) => one.dies !== null);
  expect(dead).toHaveLength(2);
  expect(dead.every((one) => deathFade(one, 3, "verdict") === 1)).toBe(true);
  p = pursue(p, state({ round: 1, size: chasersFor(20) }));
  expect(p.chasers.every((one) => one.dies === null)).toBe(true);
  expect(p.chasers).toHaveLength(chasersFor(20));
});

test("a miss lets them catch the humans, out of bullets: nothing knocks back even one that turned among them", () => {
  let p = run(null, { gap: 0.5 });
  p = pursue(p, state({ phase: "verdict", t: 3, correct: false }));
  expect(front(p)).toBe(100 - REACH);
  join(p, 95, "ana");
  p = run(p, { phase: "verdict", t: 3, correct: false }, 1);
  expect(front(p)).toBe(95);
  expect(p.chasers.some((one) => one.knocked)).toBe(false);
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
  let p = run(null, { gap: 0 });
  const victim = { name: "ana", col: 100, wait: 0.5 };
  const bitten: string[] = [];
  let reached = Infinity;
  for (let t = 0; t < 3; t += 1 / 60) {
    const wait = victim.wait - t;
    p = pursue(p, state({ gap: 0, prey: [{ ...victim, wait }], dt: 1 / 60 }));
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
  let p = run(null, { gap: 0 });
  const prey = [
    { name: "ana", col: 100, wait: 2 },
    { name: "ben", col: 110, wait: 2.35 },
  ];
  p = pursue(p, state({ gap: 0, prey, dt: 1 / 60 }));
  // From the rear, 14 columns off, it needs a fraction of a second: not yet.
  expect(p.chasers.some((one) => one.prey !== null)).toBe(false);
  const order: string[] = [];
  for (let t = 0; t < 4 && order.length < 2; t += 1 / 60) {
    const left = prey.filter((one) => !order.includes(one.name)).map((one) => ({ ...one, wait: one.wait - t }));
    p = pursue(p, state({ gap: 0, prey: left, dt: 1 / 60 }));
    for (const { victim } of p.bites) {
      order.push(victim);
      join(p, prey.find((one) => one.name === victim)!.col, victim);
    }
  }
  expect(order).toEqual(["ana", "ben"]);
  expect(BHOP).toBeGreaterThan(0);
});
