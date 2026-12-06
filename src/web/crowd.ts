import { OTHER_HUMANS, QUICK_BONUS } from "../shared/types";

/**
 * The humans a dive starts with: the player and 63 others, named after players on ZE servers. After each prompt some of
 * the others are infected, more the more common and the slower the answer: the rarest answers lose none, and the humans shoot back.
 * Whoever is infected turns, and infects others in turn. The player is never infected. The zombies come from behind, so
 * the hindmost humans are infected first.
 */
export type Side = "human" | "zombie" | "world";
/** How one died, as the feed shows it: the kill feed's icons. */
export type How = "zombie" | "skull" | "ak47" | "negev";
/**
 * A line of the kill feed. `killer` is null for a mother zombie, who turns with no one to infect them, and for a zombie
 * the map kills (`how` "skull"). `wait` is the
 * seconds until it happens, then `age` the seconds since. A human infected (`infected`) is one less. One `chased` turns
 * only once a zombie has reached them (`bite`), or `CATCH_SECONDS` after their time if none does.
 */
export type Kill = { killer: string | null; how: How; headshot: boolean; victim: string; infected: boolean; wait: number; age: number; chased?: boolean };

/** How long past their time one chased waits for a zombie to reach them before they turn anyway. */
export const CATCH_SECONDS = 5;
/** Whether a line of the feed is still to happen. */
export const pending = (kill: Kill) => kill.wait > 0 || !!kill.chased;

export type Crowd = {
  /** Every other, in the order they stand behind the player. */
  all: string[];
  /** The others still human, those already infected out of it. */
  alive: string[];
  zombies: string[];
  /** The zombies the map has killed as the humans won the round, out of `zombies` too. */
  slain: string[];
  /** The humans the zombies overran as they won the round: still standing as it ended, infected after. */
  overrun: string[];
  /** What the feed calls the player once the zombies have overrun them too, last of all; null while nothing will infect them. */
  you: string | null;
  /** Those to be infected, out of `alive` already, in the order they will be. */
  doomed: string[];
  feed: Kill[];
};

/**
 * How much of the loss a right answer given at once saves, whatever its rarity: so a quick common answer counts too, where
 * the rarity it gains from being quick (`QUICK_BONUS`) is little.
 */
export const QUICK_SAVES = 0.7;

/**
 * The share of the others still human that an answer of `rarity` points loses, given with `spare` of the air left (0 to
 * 1); a missed prompt loses the most. Quickness counts twice: up to `QUICK_BONUS` more rarity, as for the metres
 * (`metersOf`), so an Item Holder given at once loses about as few as a Leader; and up to `QUICK_SAVES` of what is left
 * of the loss, so a quick Doorhugger or Defender loses well under half what a slow one does. A slow answer loses as
 * much as its rarity alone says.
 */
export function lossOf(rarity: number, correct: boolean, spare = 0): number {
  if (!correct) return 0.4;
  const quick = Math.min(1, Math.max(0, spare));
  const worth = rarity * (1 + QUICK_BONUS * quick);
  return Math.min(1, Math.max(0, (100 - worth) / 300)) * (1 - QUICK_SAVES * quick);
}
/** How many zombies the humans shoot after an answer of `rarity` points: only the rarest answers fight back. */
export const shotsOf = (rarity: number, correct: boolean) => (!correct ? 0 : rarity >= 100 ? 2 : rarity >= 85 ? 1 : 0);

/** Seconds between one line of the feed and the next. */
const STEP = 0.35;
/** How long a line of the feed stays. */
export const FEED_SECONDS = 6;

/** The others named `names`, then numbered bots for as many as are missing. */
export function createCrowd(names: string[] = []): Crowd {
  const alive = [...new Set(names)].slice(0, OTHER_HUMANS);
  for (let n = 1; alive.length < OTHER_HUMANS; n++) if (!alive.includes(`BOT ${n}`)) alive.push(`BOT ${n}`);
  return { all: [...alive], alive, zombies: [], doomed: [], slain: [], overrun: [], you: null, feed: [] };
}

/** How many humans are left, the player among them: once the zombies have overrun them, the player is one of `doomed` till they turn. */
export const humansLeft = (crowd: Crowd) => crowd.alive.length + crowd.doomed.length + (crowd.you === null ? 1 : 0);

const pick = <T>(list: T[], random: () => number): T => list[Math.floor(random() * list.length)]!;

/**
 * What an answer of `rarity` points, given with `spare` of the air left, costs the humans, played out in the feed one
 * line after another. With the zombies `chased` after them on a map, each infected turns only once one reaches them: see `bite`.
 */
export function cull(crowd: Crowd, rarity: number, correct: boolean, random: () => number = Math.random, chased = false, spare = 0) {
  const last = Math.max(0, ...crowd.feed.map((kill) => kill.wait));
  let wait = last + STEP;
  const deaths = Math.round(crowd.alive.length * lossOf(rarity, correct, spare));
  for (let i = 0; i < deaths; i++, wait += STEP) {
    // The hindmost: the others stand behind the player in the order of `alive`.
    const victim = crowd.alive.pop()!;
    crowd.doomed.push(victim);
    // Who infects them is found as it happens, so that the newly turned infect too.
    crowd.feed.push({ killer: null, how: "zombie", headshot: false, victim, infected: true, wait, age: 0, ...(chased ? { chased } : {}) });
  }
  const shots = shotsOf(rarity, correct);
  for (let i = 0; i < shots; i++, wait += STEP) {
    crowd.feed.push({ killer: null, how: random() < 0.5 ? "ak47" : "negev", headshot: shots > 1, victim: "", infected: false, wait, age: 0 });
  }
}

/**
 * A zombie got into the humans as they held (see `holdOn`): the hindmost is infected as soon as it reaches them (`bite`).
 * Says who, or null with no one left but the player, who is never infected so.
 */
export function breach(crowd: Crowd): string | null {
  const victim = crowd.alive.pop();
  if (victim === undefined) return null;
  crowd.doomed.push(victim);
  crowd.feed.push({ killer: null, how: "zombie", headshot: false, victim, infected: true, wait: 0, age: 0, chased: true });
  return victim;
}

/**
 * The zombies won the round: they overrun the humans left, the hindmost first, and every one of them is infected. A line
 * for each in the feed, one after another from `from` seconds on, and after the lines already waiting, all of them within
 * `within` seconds. The player, called `you` in the feed, is the last: they stand foremost.
 */
export function overrun(crowd: Crowd, from: number, within: number, you: string) {
  const count = crowd.alive.length;
  const step = Math.min(STEP, within / (count + 1));
  let wait = Math.max(from, Math.max(0, ...crowd.feed.map((kill) => kill.wait)) + step);
  for (let i = 0; i < count; i++, wait += step) {
    const victim = crowd.alive.pop()!;
    crowd.doomed.push(victim);
    crowd.overrun.push(victim);
    crowd.feed.push({ killer: null, how: "zombie", headshot: false, victim, infected: true, wait, age: 0 });
  }
  crowd.you = you;
  crowd.doomed.push(you);
  crowd.feed.push({ killer: null, how: "zombie", headshot: false, victim: you, infected: true, wait, age: 0 });
}

/**
 * The humans won the round: the map kills every zombie, those still to turn among them, as a ZE map does once the round
 * is over. A skull for each in the feed, one after another from `from` seconds on, and after the lines already waiting,
 * all of them within `within` seconds.
 */
export function slay(crowd: Crowd, from: number, within: number) {
  const count = crowd.zombies.length - crowd.slain.length + crowd.doomed.length;
  if (!count) return;
  const step = Math.min(STEP, within / count);
  let wait = Math.max(from, Math.max(0, ...crowd.feed.map((kill) => kill.wait)) + step);
  for (let i = 0; i < count; i++, wait += step) crowd.feed.push({ killer: null, how: "skull", headshot: false, victim: "", infected: false, wait, age: 0 });
}

/** The feed moves on: what is due happens, and old lines go. Shots with no zombie yet to shoot, or no human left to fire, never happen. */
export function tickCrowd(crowd: Crowd, dt: number, random: () => number = Math.random) {
  for (const kill of crowd.feed) {
    if (!pending(kill)) {
      kill.age += dt;
      continue;
    }
    kill.wait -= dt;
    if (kill.wait > 0) continue;
    // One chased waits for the zombie coming for them, but not for ever.
    if (kill.chased && kill.wait > -CATCH_SECONDS) continue;
    happen(crowd, kill, random);
  }
  crowd.feed = crowd.feed.filter((kill) => kill.age < FEED_SECONDS);
}

/**
 * A zombie (`by`, null for one with no name) has reached `victim`, who is chased and due: they turn now, infected by it.
 * Says whether they did; one not yet due waits with the zombie on them.
 */
export function bite(crowd: Crowd, victim: string, by: string | null, random: () => number = Math.random): boolean {
  const kill = crowd.feed.find((one) => one.infected && one.chased && one.victim === victim && one.wait <= 0);
  if (!kill) return false;
  happen(crowd, kill, random, by);
  return true;
}

/** Nothing comes after the humans any more: each still chased turns at their time, or now if it has gone. */
export function release(crowd: Crowd, random: () => number = Math.random) {
  for (const kill of crowd.feed) {
    if (!kill.chased) continue;
    if (kill.wait <= 0) happen(crowd, kill, random);
    else delete kill.chased;
  }
}

/** A line of the feed happens. A zombie that is one of them (`by`) is who infects; else one is picked. */
function happen(crowd: Crowd, kill: Kill, random: () => number, by?: string | null) {
  delete kill.chased;
  kill.wait = Math.min(kill.wait, 0);
  if (kill.infected) {
    // The first to turn is a mother zombie, infected by no one.
    kill.killer = by && crowd.zombies.includes(by) ? by : crowd.zombies.length ? pick(crowd.zombies, random) : null;
    crowd.doomed.splice(crowd.doomed.indexOf(kill.victim), 1);
    // The player is not one of the others: they never speak in the chat as a zombie.
    if (kill.victim !== crowd.you) crowd.zombies.push(kill.victim);
  } else if (kill.how === "skull") {
    // The map kills the zombies in the order they turned; with none left to kill, the line never happens.
    const victim = crowd.zombies.find((one) => !crowd.slain.includes(one));
    if (victim === undefined) kill.age = FEED_SECONDS;
    else crowd.slain.push((kill.victim = victim));
  } else if (crowd.zombies.length && crowd.alive.length) {
    kill.killer = pick(crowd.alive, random);
    kill.victim = pick(crowd.zombies, random);
  } else kill.age = FEED_SECONDS;
}

/** The others still standing, those about to turn among them, in the order they stand. */
export function stillHuman(crowd: Crowd): string[] {
  const turned = new Set(crowd.zombies);
  return crowd.all.filter((name) => !turned.has(name));
}

/** The lines of the feed that have happened, oldest first. */
export const shown = (crowd: Crowd) => crowd.feed.filter((kill) => !pending(kill) && kill.age < FEED_SECONDS);

/** The others' names for a dive, from the server; none if it does not answer soon. */
export async function fetchNames(): Promise<string[]> {
  try {
    const res = await fetch("/api/names", { signal: AbortSignal.timeout(3000) });
    const names = res.ok ? ((await res.json()) as { names?: unknown }).names : null;
    return Array.isArray(names) ? names.filter((name): name is string => typeof name === "string") : [];
  } catch {
    return [];
  }
}
