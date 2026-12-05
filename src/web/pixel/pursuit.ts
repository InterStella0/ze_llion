import { shotsOf } from "../crowd";

/**
 * The zombies after the humans during a dive on a map. They only ever come on: the emptier the air, the closer they come
 * behind the hindmost human, and with none left they are on them. The hindmost humans turn and shoot at them all the
 * while, which only makes them flinch; only the rarest answers kill (as many as the kill feed shows shot: `shotsOf`).
 * What gets the humans away is a right answer: they run on, the further the rarer it is, and the zombies follow at a
 * walk, held off by the shooting. A missed prompt lets them catch the humans, and they stay on them.
 *
 * Columns are the world's, which the camera moves over: on screen nothing moves while the humans stand.
 */
export const CHASER_KINDS = ["shambler", "hoodie", "brute", "skeleton", "parasite", "shambler", "demon", "hoodie"] as const;
export type ChaserKind = (typeof CHASER_KINDS)[number];
const KINDS = [...new Set(CHASER_KINDS)];

/**
 * The zombie a player is once turned: picked by their name, as their suit is as a human, so the same name is always the
 * same zombie. Nothing is kept: it is worked out again wherever they are drawn.
 */
export function zombieOf(name: string): ChaserKind {
  let h = 2166136261;
  for (const c of name) h = Math.imul(h ^ c.codePointAt(0)!, 16777619) >>> 0;
  return KINDS[h % KINDS.length]!;
}

/**
 * One zombie: the player it is (null for one with no name yet, before anyone has turned), where it is, where it was as
 * the prompt (or the verdict) began, how far it has walked for its gait, whether it moved this frame, and the seconds
 * into the verdict at which it is shot dead, if it is.
 */
export type Chaser = { name: string | null; col: number; from: number; kind: ChaserKind; seed: number; walked: number; moving: boolean; dies: number | null };
export type Pursuit = { round: number; phase: "ask" | "verdict"; chasers: Chaser[]; made: number };

/** How close behind the hindmost human the foremost comes, and how far each next one is behind the one before. */
export const REACH = 14;
const SPACING = 9;
/** How far apart a new one comes in from off the left. */
const BEHIND = 16;
/** After a right answer they follow at this pace, held this much further off than they come at a miss. */
const CHASE = 10;
export const HELD = 22;
/** The first one shot dead dies this far into the verdict, each next one this much later. */
const FIRST_SHOT = 0.35;
const SHOT_EVERY = 0.3;
/** On a miss they rush the humans this fast. */
const RUSH = 70;
/** How long one shot dead takes to fade. */
export const DEATH_FADE = 0.5;

/** How many come after the humans: a couple at first, more as more have turned. */
export const chasersFor = (zombies: number) => Math.min(CHASER_KINDS.length, 2 + Math.ceil(zombies / 6));

/**
 * What the pursuit looks like now. `close` is how far the air has gone, from 0 to 1; `rear` is the column of the hindmost
 * human's left edge and `off` a column just off the left of the screen, where new ones come in from. In a verdict
 * `t` is the seconds into it and `rarity` the answer's points, `correct` whether it was right.
 */
export type PursuitState = {
  round: number;
  phase: "ask" | "verdict";
  close: number;
  t: number;
  correct: boolean;
  rarity: number;
  size: number;
  /** The players who have turned, who come after the humans as themselves. */
  zombies: string[];
  rear: number;
  off: number;
};

export function pursue(was: Pursuit | null, s: PursuitState): Pursuit {
  let p = was;
  if (!p || p.round !== s.round) {
    // Those still standing from the prompt before come on; the rest come in from off the left, one behind another.
    const chasers = (p?.chasers ?? []).filter((one) => one.dies === null);
    let made = p?.made ?? 0;
    let back = Math.min(s.off, ...chasers.map((one) => one.col - BEHIND));
    // Those who come in are players who have turned and are not coming already; before anyone has, nameless ones.
    const coming = new Set(chasers.map((one) => one.name));
    const names = s.zombies.filter((name) => !coming.has(name));
    while (chasers.length < s.size) {
      const name = names.shift() ?? null;
      chasers.push({ name, col: back, from: back, kind: name ? zombieOf(name) : CHASER_KINDS[made % CHASER_KINDS.length]!, seed: made, walked: 0, moving: false, dies: null });
      made++;
      back -= BEHIND;
    }
    p = { round: s.round, phase: s.phase, chasers, made };
    for (const one of chasers) one.from = one.col;
  }
  if (p.phase !== s.phase) {
    p.phase = s.phase;
    for (const one of p.chasers) one.from = one.col;
  }
  // The foremost first: each has its place behind the one before.
  const order = p.chasers.toSorted((a, b) => b.col - a.col);
  if (s.phase === "verdict" && s.correct) {
    const kills = shotsOf(s.rarity, true);
    order.forEach((one, i) => {
      if (one.dies === null && i < kills) one.dies = FIRST_SHOT + i * SHOT_EVERY;
    });
  }
  order.forEach((one, i) => {
    const lead = s.rear - REACH - i * SPACING;
    const target =
      s.phase === "ask" ? one.from + Math.max(0, lead - one.from) * s.close
      : s.correct ? Math.min(lead - HELD, one.from + CHASE * s.t)
      : Math.min(lead, one.from + RUSH * s.t);
    // Never back the way they came.
    const before = one.col;
    one.col = Math.max(before, target);
    one.moving = one.col - before > 1e-3;
    one.walked += one.col - before;
  });
  return p;
}

/** The most still coming at once: past it, the newly turned are left behind instead of joining them. */
export const MOST_CHASERS = 14;

/** `name`, who has just turned at `col`, joins those coming after the humans, there: says whether there was room. */
export function join(p: Pursuit, col: number, name: string): boolean {
  if (p.chasers.filter((one) => one.dies === null).length >= MOST_CHASERS) return false;
  p.chasers.push({ name, col, from: col, kind: zombieOf(name), seed: p.made++, walked: 0, moving: false, dies: null });
  return true;
}

/** How far one shot dead has faded, from 0 to 1, or 0 for one still coming. */
export const deathFade = (one: Chaser, t: number, phase: Pursuit["phase"]) =>
  phase === "verdict" && one.dies !== null ? Math.min(1, Math.max(0, (t - one.dies) / DEATH_FADE)) : 0;
