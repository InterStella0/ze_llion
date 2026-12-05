import { expect, test } from "bun:test";
import { bite, createCrowd, pending, type Crowd } from "./crowd";
import { DRY_FROM, freshHold, holdOn, pushOf, VOLLEY_SECONDS, type Hold } from "./hold";

const AIR = 25;
const DT = 1 / 60;

/** A crowd `zombies` of whom have turned. */
function crowdOf(zombies: number): Crowd {
  const crowd = createCrowd();
  for (let i = 0; i < zombies; i++) crowd.zombies.push(crowd.alive.pop()!);
  return crowd;
}

/**
 * The air runs from `from` seconds spent to `to`, a frame at a time; whoever a zombie gets in for is bitten
 * `biteAfter` seconds later. Says how many seconds in each one got in.
 */
function hold(h: Hold, crowd: Crowd, from: number, to: number, o: { leader?: boolean; swarm?: boolean; biteAfter?: number } = {}): number[] {
  const got: number[] = [];
  let inside = 0;
  for (let spent = from; spent < to - 1e-9; ) {
    const next = Math.min(to, spent + DT);
    const breaches = h.breaches;
    holdOn(h, crowd, { dt: DT, spent: next / AIR, share: (next - spent) / AIR, leader: !!o.leader, swarm: !!o.swarm });
    if (h.breaches > breaches) {
      got.push(next);
      inside = 0;
    }
    if (h.inside !== null && (inside += DT) >= (o.biteAfter ?? 0.3)) bite(crowd, h.inside, null);
    spent = next;
  }
  return got;
}

test("while the guns hold out the zombies are held off, however long it takes", () => {
  const crowd = crowdOf(52);
  const h = freshHold();
  expect(hold(h, crowd, 0, AIR * (1 - DRY_FROM))).toEqual([]);
  expect(h.gap).toBe(1);
  expect(crowd.alive).toHaveLength(63 - 52);
});

test("once they run dry the zombies push in and get the hindmost, who turns once bitten; then every human fires and knocks them back", () => {
  const crowd = crowdOf(0);
  const h = freshHold();
  const hindmost = crowd.alive.at(-1)!;
  hold(h, crowd, 0, AIR * (1 - DRY_FROM) + 1);
  expect(h.gap).toBeLessThan(1);
  expect(h.gap).toBeGreaterThan(0);
  // In they get, and the push waits on the one they got in for.
  const [at] = hold(h, crowd, AIR * (1 - DRY_FROM) + 1, AIR, { biteAfter: Infinity });
  expect(at).toBeGreaterThan(AIR * (1 - DRY_FROM) + 2);
  expect(h.breaches).toBe(1);
  expect(h.inside).toBe(hindmost);
  expect(h.gap).toBe(0);
  expect(crowd.doomed).toEqual([hindmost]);
  expect(crowd.feed.find((kill) => kill.victim === hindmost)).toMatchObject({ infected: true, chased: true });
  expect(bite(crowd, hindmost, null)).toBe(true);
  expect(crowd.zombies).toEqual([hindmost]);
  holdOn(h, crowd, { dt: DT, spent: 1, share: 0, leader: false, swarm: false });
  expect(h).toMatchObject({ inside: null, gap: 1, volley: 0 });
  holdOn(h, crowd, { dt: VOLLEY_SECONDS, spent: 1, share: 0, leader: false, swarm: false });
  expect(h.volley).toBe(VOLLEY_SECONDS);
});

test("the slower the answer the more get in, the first a few seconds after the guns start running dry", () => {
  const lost = [0.7, 0.8, 0.9, 1].map((share) => hold(freshHold(), crowdOf(0), 0, AIR * share).length);
  expect(lost).toEqual([0, 0, 1, 2]);
  const [first] = hold(freshHold(), crowdOf(0), 0, AIR);
  expect(first! - AIR * (1 - DRY_FROM)).toBeGreaterThan(2);
  expect(first! - AIR * (1 - DRY_FROM)).toBeLessThan(4);
});

test("the more have turned and the fewer are left to shoot, the more get in; a Leader's laser holds them better", () => {
  const got = (zombies: number, leader = false) => hold(freshHold(), crowdOf(zombies), 0, AIR, { leader }).length;
  const counts = [0, 20, 40, 52].map((zombies) => got(zombies));
  for (let i = 1; i < counts.length; i++) expect(counts[i]!).toBeGreaterThanOrEqual(counts[i - 1]!);
  expect(counts.at(-1)!).toBeGreaterThan(counts[0]!);
  expect(pushOf(20, 40, true)).toBeLessThan(pushOf(20, 40, false));
  expect(pushOf(1000, 1, false)).toBe(pushOf(10_000, 1, false));
});

test("no push while the air stands still, as an answer is judged or the verdict is shown", () => {
  const crowd = crowdOf(40);
  const h = freshHold();
  hold(h, crowd, 0, AIR * 0.8);
  const gap = h.gap;
  for (let i = 0; i < 600; i++) holdOn(h, crowd, { dt: DT, spent: 0.8, share: 0, leader: false, swarm: false });
  expect(h.gap).toBe(gap);
});

test("in a swarm they come in as the air runs out but never get in", () => {
  const crowd = crowdOf(52);
  const h = freshHold();
  expect(hold(h, crowd, 0, AIR, { swarm: true })).toEqual([]);
  expect(h.gap).toBeGreaterThan(0);
  expect(h.gap).toBeLessThan(0.5);
});

test("with only the player left there is no one more for them to get", () => {
  const crowd = crowdOf(63);
  const h = freshHold();
  expect(hold(h, crowd, 0, AIR)).toEqual([]);
  expect(h.gap).toBe(0);
  expect(crowd.feed.some(pending)).toBe(false);
});
