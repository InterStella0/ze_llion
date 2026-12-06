import { breach, pending, type Crowd } from "./crowd";

/**
 * The humans holding where they stopped for a prompt, and the zombies pushing in on them. For the first moments
 * (`HELD_FOR` of the air) the humans' fire keeps the zombies at a distance (`gap` 1). Then they push in, faster and faster
 * as the air goes. One that gets in (`gap` 0) bites the hindmost human, who turns. Then every human fires at once
 * (`volley`) and knocks them all back, and they push in again. So the humans turn one after another all the while the
 * player answers, and the sooner the answer, the fewer: most of what a prompt costs is lost here, before the answer is
 * played, and only a common answer costs more after (`cull`). The guns running dry (`DRY_FROM`) is only heard and seen.
 *
 * How hard they push is a share of the humans left (`HOLD_LOSS` of them over the whole air), and harder the more have
 * turned and the fewer are left to shoot (`pushOf`). A Leader's laser holds them better. In a swarm the air is the time
 * to answer in, not a choice, so the zombies come in as it runs out but never get in.
 */
export type Hold = {
  /** How far off the zombies are pushed, from 1, as far as the guns keep them, to 0, in among the humans. */
  gap: number;
  /** The human a zombie is in the crowd for, till they have turned: the push waits on them. */
  inside: string | null;
  /** How many have been got this prompt. */
  breaches: number;
  /** Seconds since the humans last fired as one; Infinity before they have this prompt. */
  volley: number;
};

export const freshHold = (): Hold => ({ gap: 1, inside: null, breaches: 0, volley: Infinity });

/** The share of the air left when the humans' guns start running dry (heard as dry fire and reloads: `Sound.dry`). */
export const DRY_FROM = 1 / 3;
/** The share of the air, from the start of a prompt, for which the humans' fire keeps the zombies right off. */
export const HELD_FOR = 0.08;
/**
 * The share of the others still human that get in over the whole air, the first zombies against a full crowd. More is
 * pushed than gets in, as the push waits while each one bites.
 */
const HOLD_LOSS = 0.25;
const PUSHED_PER_LOST = 1.35;
/** How much more they push for each doubling or so of zombies to humans, and the most more they ever do. */
const ODDS = 0.6;
const MOST_ODDS = 1.6;
/** How much less they get in while the player leads. */
const LASER = 0.75;
/** In a swarm, how close they come as the air runs out. */
const SWARM_GAP = 0.3;
/** How long one volley lasts. */
export const VOLLEY_SECONDS = 0.7;

/**
 * How many zombies they push in, the whole air through: `zombies` against `humans` left to shoot (the player among them),
 * with two at the start before anyone has turned. A share of the others, more with more zombies and fewer humans.
 */
export function pushOf(zombies: number, humans: number, leader: boolean): number {
  const odds = (zombies + 2) / Math.max(1, humans);
  const others = Math.max(0, humans - 1);
  return others * HOLD_LOSS * PUSHED_PER_LOST * Math.min(MOST_ODDS, 1 + ODDS * Math.log1p(odds)) * (leader ? LASER : 1);
}

/** How far into the push they are with `spent` of the air gone, from 0, still held right off, to 1, the air out. */
export const pressure = (spent: number) => Math.min(1, Math.max(0, (spent - HELD_FOR) / (1 - HELD_FOR)));

/**
 * How far they push in as the pressure goes from `from` to `to`, in gaps, with `push` of them getting in over the whole
 * stretch: twice as hard at the end as at the start.
 */
const pushed = (push: number, from: number, to: number) => (push * (to - from + (to * to - from * from) / 2)) / 1.5;

/**
 * The hold goes on for `dt` seconds, over which the air went from `spent - share` to `spent` of it gone (`share` 0 while
 * it stands still: in a verdict, or while an answer is judged). `swarm` keeps them out.
 */
export function holdOn(hold: Hold, crowd: Crowd, o: { dt: number; spent: number; share: number; leader: boolean; swarm: boolean }) {
  hold.volley += o.dt;
  // Once the one who got in has bitten, every human fires and knocks them all back.
  if (hold.inside !== null && !crowd.feed.some((kill) => kill.victim === hold.inside && pending(kill))) {
    hold.inside = null;
    hold.gap = 1;
    hold.volley = 0;
  }
  if (o.share <= 0 || hold.inside !== null) return;
  if (o.swarm) {
    // They only come in as the guns run dry.
    hold.gap = 1 - (1 - SWARM_GAP) * Math.min(1, Math.max(0, (o.spent - (1 - DRY_FROM)) / DRY_FROM));
    return;
  }
  const push = pushOf(crowd.zombies.length, crowd.alive.length + 1, o.leader);
  hold.gap -= pushed(push, pressure(o.spent - o.share), pressure(o.spent));
  if (hold.gap > 0) return;
  hold.gap = 0;
  // With only the player left, there is no one else for them to get: they stay on them.
  const victim = breach(crowd);
  if (victim === null) return;
  hold.inside = victim;
  hold.breaches++;
}
