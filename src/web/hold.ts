import { breach, pending, type Crowd } from "./crowd";

/**
 * The humans holding where they stopped for a prompt, and the zombies pushing in on them. While the humans' guns hold out,
 * the shooting keeps the zombies at a distance (`gap` 1). Once the guns start running dry (`DRY_FROM` of the air left),
 * the zombies push in, faster and faster as the bullets run out. One that gets in (`gap` 0) bites the hindmost human, who
 * turns. Then every human fires at once (`volley`) and knocks them all back, and they push in again. So the slower the
 * answer, the more humans are lost before it is even played, on top of what the answer itself costs (`cull`).
 *
 * How hard they push is the zombies against the humans' guns: the more have turned and the fewer are left to shoot, the
 * more get in (`pushOf`). A Leader's laser holds them better. In a swarm the air is the time to answer in, not a choice,
 * so the zombies come in as it runs out but never get in.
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
/** How many get in at worst, from the guns running dry to the air running out, with the first zombies against a full crowd. */
const PUSH = 3;
/** How much more they push for each doubling or so of zombies to humans, and the most they ever get in. */
const ODDS = 0.6;
const MOST_PUSH = 6;
/** How much less they get in while the player leads. */
const LASER = 0.75;
/** In a swarm, how close they come as the air runs out. */
const SWARM_GAP = 0.3;
/** How long one volley lasts. */
export const VOLLEY_SECONDS = 0.7;

/**
 * How many zombies get in, the guns' whole dry stretch through: `zombies` against `humans` left to shoot (the player
 * among them), with two at the start before anyone has turned. More zombies and fewer humans push harder.
 */
export function pushOf(zombies: number, humans: number, leader: boolean): number {
  const odds = (zombies + 2) / Math.max(1, humans);
  return Math.min(MOST_PUSH, PUSH * (1 + ODDS * Math.log1p(odds))) * (leader ? LASER : 1);
}

/** How dry the guns are with `spent` of the air gone, from 0, still holding out, to 1, the air out. */
export const dryness = (spent: number) => Math.min(1, Math.max(0, (spent - (1 - DRY_FROM)) / DRY_FROM));

/**
 * How far they push in as the guns go from `from` dry to `to`, in gaps, with `push` of them getting in over the whole
 * stretch. They push in at once as the guns start running dry, and harder as the bullets run out: twice as hard at the
 * end as at the start.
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
    hold.gap = 1 - (1 - SWARM_GAP) * dryness(o.spent);
    return;
  }
  const push = pushOf(crowd.zombies.length, crowd.alive.length + 1, o.leader);
  hold.gap -= pushed(push, dryness(o.spent - o.share), dryness(o.spent));
  if (hold.gap > 0) return;
  hold.gap = 0;
  // With only the player left, there is no one else for them to get: they stay on them.
  const victim = breach(crowd);
  if (victim === null) return;
  hold.inside = victim;
  hold.breaches++;
}
