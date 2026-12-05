import { shotsOf } from "../crowd";

/**
 * The zombies after the humans during a dive on a map. At a prompt they come in to the humans' line of fire and are held
 * there, as far off as the hold's `gap` says (see `holdOn`): pushing in as the guns run dry, in among the humans as one
 * gets in, and knocked back as every human fires at once once it has bitten. The hindmost humans shoot at them all the
 * while, which only knocks them back; only the rarest answers kill (as many as the kill feed shows shot: `shotsOf`).
 * What gets the humans away is a right answer: they run on, the further the rarer it is, and the zombies are shot back
 * off them and follow at a walk, held off by the shooting. A missed prompt leaves the humans out of bullets: the
 * zombies catch them, and nothing knocks them back.
 *
 * No one turns without a zombie on them: for each human to be infected (`prey`) the nearest free one goes for them,
 * setting off so as to reach them as their line of the feed is due, and bites (`bites`) once it has and it is. Whoever
 * is bitten turns and joins them (`join`), free to go for the next. Any going faster than a walk bunny hops, as a
 * zombie does in Counter-Strike: one jump straight into the next as it lands, each a little faster than the last.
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
 * into the verdict at which it is shot dead, if it is. `prey` is the human it goes for; `hop` the seconds into the
 * jump it is in, null on the ground, and `hops` how many it has made one straight after another. `knocked` is whether
 * the humans' bullets knocked it back this frame.
 */
export type Chaser = {
  name: string | null;
  col: number;
  from: number;
  kind: ChaserKind;
  seed: number;
  walked: number;
  moving: boolean;
  dies: number | null;
  prey: string | null;
  hop: number | null;
  hops: number;
  knocked: boolean;
};
/** `bites` are this frame's: who was bitten, and by whom. */
export type Pursuit = { round: number; phase: "ask" | "verdict"; chasers: Chaser[]; made: number; bites: { victim: string; by: string | null }[] };
/** A human to be infected: their column, and the seconds till their line of the feed is due (0 or less once it is). */
export type Prey = { name: string; col: number; wait: number };

/** How close behind the hindmost human the foremost comes, and how far each next one is behind the one before. */
export const REACH = 14;
const SPACING = 9;
/** How far apart a new one comes in from off the left. */
const BEHIND = 16;
/** How much further off than that the humans' fire holds them while it holds out (`Hold.gap` 1). */
export const LINE = 24;
/**
 * At a prompt they come on to where the hold has them at `CLOSE_IN` times the way still to go a second, at a walk at
 * the least and as fast as they hop at the most; knocked back, they lose all but `KNOCK`'s share of the way back a second.
 */
const CLOSE_IN = 2.5;
const WALK = 12;
const KNOCK = 6;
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
/** How close behind the left edge of the human it goes for one has to come to bite: on them. */
export const BITE = 8;
/**
 * Going for a human, one bunny hops at `BHOP` columns a second, `BHOP_GAIN` faster each hop after the first, up to
 * `BHOP_TOP`. Each hop is `HOP_SECONDS` long and `HOP_HEIGHT` rows high at the top; any going faster than `HOP_FROM`
 * hops, the rush at a miss too.
 */
export const BHOP = 90;
const BHOP_GAIN = 14;
export const BHOP_TOP = 160;
export const HOP_SECONDS = 0.42;
const HOP_HEIGHT = 7;
const HOP_FROM = 30;

/** How high off the floor one is, in rows. */
export function liftOf(one: Chaser): number {
  if (one.hop === null) return 0;
  const p = Math.min(1, one.hop / HOP_SECONDS);
  return Math.round(HOP_HEIGHT * 4 * p * (1 - p));
}

const fresh = (name: string | null, col: number, kind: ChaserKind, seed: number): Chaser => ({
  name, col, from: col, kind, seed, walked: 0, moving: false, dies: null, prey: null, hop: null, hops: 0, knocked: false,
});

/** How many come after the humans: a couple at first, more as more have turned. */
export const chasersFor = (zombies: number) => Math.min(CHASER_KINDS.length, 2 + Math.ceil(zombies / 6));

/**
 * What the pursuit looks like now. `gap` is how far off the humans' fire holds them at a prompt (`Hold.gap`); `rear` is the column of the hindmost
 * human's left edge and `off` a column just off the left of the screen, where new ones come in from. In a verdict
 * `t` is the seconds into it and `rarity` the answer's points, `correct` whether it was right.
 */
export type PursuitState = {
  round: number;
  phase: "ask" | "verdict";
  gap: number;
  t: number;
  correct: boolean;
  rarity: number;
  size: number;
  /** The players who have turned, who come after the humans as themselves. */
  zombies: string[];
  rear: number;
  off: number;
  /** Those to be infected, the first to turn first. */
  prey: Prey[];
  /** Seconds since the last frame. */
  dt: number;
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
      chasers.push(fresh(name, back, name ? zombieOf(name) : CHASER_KINDS[made % CHASER_KINDS.length]!, made));
      made++;
      back -= BEHIND;
    }
    p = { round: s.round, phase: s.phase, chasers, made, bites: [] };
    for (const one of chasers) one.from = one.col;
  }
  if (p.phase !== s.phase) {
    p.phase = s.phase;
    for (const one of p.chasers) one.from = one.col;
  }
  p.bites = [];
  hunt(p, s);
  // The foremost first: each has its place behind the one before.
  const order = p.chasers.toSorted((a, b) => b.col - a.col);
  if (s.phase === "verdict" && s.correct) {
    const kills = shotsOf(s.rarity, true);
    order.forEach((one, i) => {
      if (one.dies === null && i < kills) one.dies = FIRST_SHOT + i * SHOT_EVERY;
    });
  }
  const prey = new Map(s.prey.map((one) => [one.name, one]));
  order.forEach((one, i) => {
    const before = one.col;
    const victim = one.prey === null ? undefined : prey.get(one.prey);
    if (victim) {
      // It goes for them as fast as it hops, and once on them stays on them till they are due.
      const speed = Math.min(BHOP_TOP, BHOP + one.hops * BHOP_GAIN);
      one.col = Math.max(before, Math.min(victim.col - BITE, before + speed * s.dt));
      if (one.col >= victim.col - BITE - 0.5 && victim.wait <= 0) {
        p.bites.push({ victim: victim.name, by: one.name });
        one.prey = null;
      }
    } else {
      const lead = s.rear - REACH - i * SPACING;
      const target =
        s.phase === "ask" ? lead - s.gap * LINE
        : s.correct ? Math.min(lead - HELD, one.from + CHASE * s.t)
        : Math.min(lead, one.from + RUSH * s.t);
      // Out of bullets at a miss, nothing knocks them back; otherwise one past where the humans' fire holds it is knocked back to it.
      const shot = s.phase === "ask" || s.correct;
      if (shot && target < before) one.col = target + (before - target) * Math.exp(-KNOCK * s.dt);
      else if (s.phase === "ask") one.col = before + Math.min(target - before, Math.min(BHOP_TOP, Math.max(WALK, (target - before) * CLOSE_IN)) * s.dt);
      else one.col = Math.max(before, target);
    }
    one.knocked = one.col < before - 1e-3;
    one.moving = one.col - before > 1e-3;
    if (one.moving) one.walked += one.col - before;
    hop(one, s.dt > 0 ? (one.col - before) / s.dt : 0, s.dt);
  });
  return p;
}

/**
 * Sends free ones after those to be infected, the first to turn first: for each, the nearest free one behind them, once
 * it has to set off to reach them in time. Each waits for the one before, so they turn in order. One whose human has
 * turned, or who is shot, is free again.
 */
function hunt(p: Pursuit, s: PursuitState) {
  const wanted = new Set(s.prey.map((one) => one.name));
  for (const one of p.chasers) if (one.prey !== null && (!wanted.has(one.prey) || one.dies !== null)) one.prey = null;
  const hunted = new Set(p.chasers.map((one) => one.prey));
  for (const victim of s.prey) {
    if (hunted.has(victim.name)) continue;
    const free = p.chasers.filter((one) => one.prey === null && one.dies === null && one.col <= victim.col).sort((a, b) => b.col - a.col)[0];
    if (!free || (victim.col - BITE - free.col) / BHOP < victim.wait) break;
    free.prey = victim.name;
  }
}

/** One going `speed` columns a second jumps, and as it lands jumps again while it is still going as fast: a bunny hop. */
function hop(one: Chaser, speed: number, dt: number) {
  const going = speed > HOP_FROM;
  if (one.hop === null) {
    if (going) one.hop = 0;
    return;
  }
  one.hop += dt;
  if (one.hop < HOP_SECONDS) return;
  if (going) {
    one.hop -= HOP_SECONDS;
    one.hops++;
  } else {
    one.hop = null;
    one.hops = 0;
  }
}

/** The most still coming at once: past it, the newly turned are left behind instead of joining them. */
export const MOST_CHASERS = 14;

/** `name`, who has just turned at `col`, joins those coming after the humans, there: says whether there was room. */
export function join(p: Pursuit, col: number, name: string): boolean {
  if (p.chasers.filter((one) => one.dies === null).length >= MOST_CHASERS) return false;
  p.chasers.push(fresh(name, col, zombieOf(name), p.made++));
  return true;
}

/** How far one shot dead has faded, from 0 to 1, or 0 for one still coming. */
export const deathFade = (one: Chaser, t: number, phase: Pursuit["phase"]) =>
  phase === "verdict" && one.dies !== null ? Math.min(1, Math.max(0, (t - one.dies) / DEATH_FADE)) : 0;
