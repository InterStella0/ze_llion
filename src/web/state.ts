import { DEFAULT_AIR, DROP_SECONDS, SWARM_MOST, SWARM_PAUSE, SWARM_STEP, playbackSeconds, type Scored, type SwarmAnswer } from "../shared/room";
import { chatter, mapSays, someoneSays, tickChat, voteLeader, type ChatLine } from "./chat";
import { createCrowd, cull, fetchNames, overrun, pending, release, slay, tickCrowd, type Crowd } from "./crowd";
import { freshHold, holdOn, type Hold } from "./hold";
import { t } from "./language";
import { todaysTheme } from "./pixel/themes";
import { tierOf } from "./pixel/tiers";
import { METERS_PER_POINT, TIERS, metersOf, type DailyDive, type DailyRecorded, type GamePrompt, type Verdict } from "../shared/types";

/** Seconds of air the diver has for each prompt. Wrong answers can be retried until it runs out. */
export const AIR_SECONDS = 25;
export const CHAOS_AIR_SECONDS = 8;
export const SWARM_AIR_SECONDS = DEFAULT_AIR.swarm;
export { DROP_SECONDS };
/** How long a lost chaos dive takes to die, before the end screen. */
export const LOST_SECONDS = 7.5;

/** Unlit when the air ran out before a correct answer. `rarity` is the points that lit it: in a swarm, all its answers'. */
export type Lamp = { depth: number; lit: boolean; rarity: number };
/**
 * In a swarm, `answers` are all the right answers to the prompt, the rarest first, `answer` the rarest, and `rarity` their
 * points in all. `suits` are those its right answers unlock. A right answer outside a swarm has the seconds of air it `took` and those `left`,
 * and the `meters` it took the humans, its quickness among them (`metersOf`).
 */
export type Result = { answer: string; rarity: number; correct: boolean; answers?: string[]; suits?: number[]; took?: number; left?: number; meters?: number };
/**
 * A chaos dive opens with the diver being dropped off ("drop"). After the last verdict the diver is hauled up ("ascent");
 * at the surface the end screen opens ("done"). A chaos dive ends at the first prompt whose air runs out: the signal is
 * "lost", and then the end screen opens.
 */
export type Phase = "title" | "drop" | "ask" | "verdict" | "ascent" | "lost" | "done";

/**
 * A swarm, as a room's but alone: while the air lasts the diver gives as many answers as they can, and is told only
 * whether each is right (`mine`, which keeps each one's points unseen). Once it is out and "Time's up" has stood a moment,
 * the right ones are played back ("verdict"), the least first, each taking the diver down: `played`, as in `RoomSwarm`.
 */
export type Swarming = {
  mine: (SwarmAnswer & { rarity: number; suit?: number })[];
  /** Whether the answer last said briefly was one given again, not a wrong one. */
  repeated: boolean;
  /** The `phaseTime` the air ran out at. */
  spentAt: number | null;
  played: { scored: Scored[]; out: number; started: boolean } | null;
};
export type Kind = "descend" | "chaos" | "swarm";

/**
 * A daily dive: which day's, and whether it is the player's scored one; if not, `depth` is how deep that one went.
 * `beaten` comes once the scored one's depth is kept.
 */
export type Daily = Omit<DailyDive, "prompts"> & Partial<DailyRecorded>;

export type Game = {
  phase: Phase;
  chaos: boolean;
  /** Null in any dive but a swarm. */
  swarm: Swarming | null;
  daily: Daily | null;
  /** Seconds since the phase began. */
  phaseTime: number;
  prompts: GamePrompt[];
  round: number;
  input: string;
  air: number;
  /** The answer that is with the server, while one is. */
  judging: string | null;
  /** How many guesses the player has sent since the game began: each presses a trigger. */
  guesses: number;
  /** The latest wrong answer to this prompt, and the `phaseTime` at which it was rejected. */
  rejected: { text: string; at: number } | null;
  /** Depth in metres. */
  depth: number;
  lamps: Lamp[];
  result: Result | null;
  results: Result[];
  /** The humans of the dive, who fall as it goes. */
  crowd: Crowd;
  /** The zombies pushing in on the humans as they hold for the prompt: see `holdOn`. */
  hold: Hold;
  /** What the map and the other players say: see `chat`. */
  chat: ChatLine[];
  /**
   * After a Leader answer the humans vote the player their leader: the seconds until the last vote is in, and they lead
   * from then to the end of the round, from 0 on. Null while nobody has voted for them.
   */
  leaderIn: number | null;
};

export function createGame(): Game {
  return {
    phase: "title", chaos: false, swarm: null, daily: null, phaseTime: 0, prompts: [], round: 0, input: "", air: AIR_SECONDS,
    judging: null, guesses: 0, rejected: null, depth: 0, lamps: [], result: null, results: [], crowd: createCrowd(), hold: freshHold(), chat: [], leaderIn: null,
  };
}

export const fullAir = (game: Game) => (game.swarm ? SWARM_AIR_SECONDS : game.chaos ? CHAOS_AIR_SECONDS : AIR_SECONDS);
const swarming = (): Swarming => ({ mine: [], repeated: false, spentAt: null, played: null });
/** Whether a chaos dive ended because the air ran out. */
export const lostDive = (game: Game) => game.chaos && game.results.at(-1)?.correct === false;
/** With fewer humans than this left at the end, the player among them, the zombies win the round. */
export const ZOMBIES_WIN_UNDER = 8;
/**
 * The humans left as a dive ends, the player among them: those still to turn are lost already. Those the zombies overran
 * once they had won count, as they were standing when the round ended.
 */
export const survivors = (game: Game) => game.crowd.alive.length + game.crowd.overrun.length + 1;
/** Whether the humans won the round: enough of them are left, and the player did not run out of air in chaos. */
export const humansWon = (game: Game) => !lostDive(game) && survivors(game) >= ZOMBIES_WIN_UNDER;

/** How long a room's dive takes to haul every diver up before its end screen: the deeper, the longer. */
export function ascentSeconds(depth: number): number {
  return 1 + 2 * Math.min(1, depth / 5000);
}
/** How long a dive's end takes alone: the humans run on to the ramp the round ends at, go up it into the bunker and hold it. */
export const RAMP_SECONDS = 6.5;
/**
 * A round the humans won on a map ends with the map killing the zombies: from `SLAIN_FROM` seconds into the end, as the
 * bunker's door has shut (see `BUNKER_WAIT` and `BUNKER_SHUT` in scene.ts), all within `SLAIN_WITHIN`. One the zombies
 * won ends with them infecting every human left: from `OVERRUN_FROM`, as they rush up the ramp into the bunker (see
 * `horde` in scene.ts), all within `OVERRUN_WITHIN`. Either way the end screen waits until the feed has shown the last
 * line for `LAST_SHOWN`.
 */
export const SLAIN_FROM = 8.3;
const SLAIN_WITHIN = 1.5;
export const OVERRUN_FROM = 3.2;
const OVERRUN_WITHIN = 1.2;
const LAST_SHOWN = 1.5;
/** Whether the end of a round on a map is still waiting for lines of the feed, or for the last of them to be seen. */
const settling = (crowd: Crowd) => crowd.feed.some(pending) || crowd.feed.some((kill) => kill.age < LAST_SHOWN);

function enter(game: Game, phase: Phase) {
  game.phase = phase;
  game.phaseTime = 0;
}

/** With the air down to this share of it, the zombies are close behind, and someone says so. */
const CLOSE = 0.35;

/** The player's name, as the other humans call them in the chat: the account's or Discord's, or else "You". */
let you: string | null = null;
export function nameThePlayer(name: string | null) {
  you = name;
}
/** Whether the player leads the round: the humans have voted them in. */
export const leads = (game: Game) => game.leaderIn !== null && game.leaderIn <= 0;
/** A Leader answer has the humans vote the player their leader, unless they lead already. */
function vote(game: Game, rarity: number, correct: boolean) {
  if (correct && game.leaderIn === null && tierOf(rarity) === tierOf(TIERS.rare)) game.leaderIn = voteLeader(game.chat, game.crowd, you ?? t().ending.you);
}

function finish(game: Game, result: Result) {
  // How quick it was has counted already, in the hold (`press`); what is left is what a common answer costs.
  cull(game.crowd, result.rarity, result.correct, Math.random, true);
  chatter(game.chat, game.crowd, t().chat, result.rarity, result.correct);
  vote(game, result.rarity, result.correct);
  game.result = result;
  game.results.push(result);
  enter(game, "verdict");
}

/** The ids of the built-in packs and of the player's own packs a dive draws from. */
export type Chosen = { builtIn: string[]; own: string[] };

/** Without `packs`, the dive draws from the built-in packs of the player's language. Says whether the dive began. */
export async function start(game: Game, packs?: Chosen, kind: Kind = "descend"): Promise<boolean> {
  const query = new URLSearchParams(packs && { builtIn: packs.builtIn.join(","), own: packs.own.join(",") });
  if (kind === "swarm") query.set("swarm", "1");
  const res = await fetch(query.size ? `/api/game?${query}` : "/api/game");
  if (!res.ok) return false;
  const { prompts } = (await res.json()) as { prompts: GamePrompt[] };
  const chaos = kind === "chaos";
  Object.assign(game, createGame(), { prompts, chaos, swarm: kind === "swarm" ? swarming() : null });
  name(game);
  game.air = fullAir(game);
  enter(game, chaos ? "drop" : "ask");
  mapSays(game.chat, t().chat.maps[todaysTheme().id].start);
  return true;
}

/** Today's daily dive, in normal mode. Says whether it began. */
export async function startDaily(game: Game): Promise<boolean> {
  const res = await fetch("/api/daily", { method: "POST" });
  if (!res.ok) return false;
  const { prompts, ...daily } = (await res.json()) as DailyDive;
  Object.assign(game, createGame(), { prompts, daily });
  name(game);
  enter(game, "ask");
  return true;
}

/** The dive begins with bots, who take the names of players on ZE servers once they come, if no one has turned yet. */
function name(game: Game) {
  const crowd = game.crowd;
  void fetchNames().then((names) => {
    if (game.crowd === crowd && names.length && !crowd.feed.length && !crowd.zombies.length) game.crowd = createCrowd(names);
  });
}

/** Keeps how deep the scored daily dive went: when it ends, or when it is left, which ends it too. */
function recordDaily(game: Game) {
  const daily = game.daily;
  if (!daily?.scored) return;
  void fetch(`/api/daily/${daily.day}`, { method: "PUT", body: JSON.stringify({ depth: Math.round(game.depth) }) })
    .then((res) => (res.ok ? (res.json() as Promise<DailyRecorded>) : null))
    .then((recorded) => recorded && (daily.beaten = recorded.beaten), () => {});
}

export function keepCard(day: string, picture: Blob, text: string) {
  const form = new FormData();
  form.set("picture", picture);
  form.set("text", text);
  void fetch(`/api/daily/${day}/card`, { method: "PUT", body: form }).catch(() => {});
}

function fail(game: Game) {
  game.lamps.push({ depth: game.depth, lit: false, rarity: 0 });
  finish(game, { answer: "", rarity: 0, correct: false });
  // Out of air in chaos the dive is lost: no zombies come on to reach those still to turn.
  if (game.chaos) {
    release(game.crowd);
    enter(game, "lost");
  }
}

/** A wrong answer only costs the time it took. */
async function attempt(game: Game) {
  const prompt = game.prompts[game.round]!;
  const typed = game.input.trim();
  game.input = "";
  game.judging = typed;
  game.guesses++;
  const res = await fetch("/api/answer", {
    method: "POST",
    body: JSON.stringify({ promptId: prompt.id, answer: typed }),
  });
  const verdict = (await res.json()) as Verdict;
  // The dive was left while the answer was with the server: it counts for nothing.
  if (game.prompts[game.round] !== prompt) return;
  game.judging = null;
  if (verdict.answer !== null) {
    // The sooner it is given, the further it takes the humans.
    const meters = metersOf(verdict.rarity, game.air, fullAir(game));
    game.depth += meters;
    game.lamps.push({ depth: game.depth, lit: true, rarity: verdict.rarity });
    const air = { took: fullAir(game) - game.air, left: game.air, meters };
    finish(game, { answer: verdict.answer, rarity: verdict.rarity, correct: true, ...(verdict.suit === undefined ? {} : { suits: [verdict.suit] }), ...air });
  } else if (game.air <= 0) {
    fail(game);
  } else {
    game.rejected = { text: typed, at: game.phaseTime };
  }
}

/**
 * One answer of a swarm, judged by the pack alone while the air lasts on: one given already, by the pack's name for it
 * or as typed, is turned away. One judged after the playback has begun counts for nothing.
 */
async function give(game: Game, swarm: Swarming) {
  const prompt = game.prompts[game.round]!;
  const typed = game.input.trim();
  game.input = "";
  if (swarm.mine.length >= SWARM_MOST) return;
  game.guesses++;
  const again = () => {
    game.rejected = { text: typed, at: game.phaseTime };
    swarm.repeated = true;
  };
  if (swarm.mine.some((one) => one.text.toLowerCase() === typed.toLowerCase())) return again();
  const res = await fetch("/api/answer", { method: "POST", body: JSON.stringify({ promptId: prompt.id, answer: typed, swarm: true }) });
  const verdict = (await res.json()) as Verdict;
  if (game.swarm !== swarm || game.prompts[game.round] !== prompt || game.phase !== "ask") return;
  if (verdict.answer !== null && swarm.mine.some((one) => one.answer === verdict.answer)) return again();
  swarm.mine.push({ text: typed, answer: verdict.answer, rarity: verdict.rarity, suit: verdict.suit });
  if (verdict.answer !== null) return;
  game.rejected = { text: typed, at: game.phaseTime };
  swarm.repeated = false;
}

/** The air never stops in a swarm: answers are judged while the diver gives more. */
function tickSwarm(game: Game, swarm: Swarming, dt: number) {
  if (game.phase === "ask") {
    const was = game.air;
    game.air = Math.max(0, game.air - dt);
    press(game, was, dt);
    if (game.air > 0) return;
    // What is still typed as the air runs out goes as one more answer, judged while "Time's up" stands.
    if (swarm.spentAt === null) {
      swarm.spentAt = game.phaseTime;
      if (game.input.trim()) void give(game, swarm);
    }
    if (game.phaseTime < swarm.spentAt + SWARM_PAUSE) return;
    const scored = swarm.mine.flatMap(({ answer, rarity }): Scored[] => (answer === null ? [] : [{ answer, rarity, shared: 1, points: rarity }]));
    swarm.played = { scored: scored.toSorted((a, b) => a.points - b.points), out: 0, started: true };
    game.rejected = null;
    enter(game, "verdict");
  }
  if (game.phase !== "verdict" || !swarm.played) return;
  // The camera is on the diver already, so the first answer comes out at once.
  const { scored } = swarm.played;
  const out = Math.min(scored.length, Math.floor(game.phaseTime / SWARM_STEP) + 1);
  for (const one of scored.slice(swarm.played.out, out)) game.depth += one.points * METERS_PER_POINT;
  swarm.played.out = out;
  if (game.phaseTime < playbackSeconds(scored.length, 0)) return;
  const points = scored.reduce((sum, one) => sum + one.points, 0);
  const answers = scored.toReversed().map((one) => one.answer);
  game.lamps.push({ depth: game.depth, lit: points > 0, rarity: points });
  const suits = [...new Set(swarm.mine.flatMap((one) => (one.suit === undefined ? [] : [one.suit])))];
  game.results.push({ answer: answers[0] ?? "", rarity: points, correct: points > 0, answers, ...(suits.length ? { suits } : {}) });
  cull(game.crowd, points, points > 0, Math.random, true);
  chatter(game.chat, game.crowd, t().chat, points, points > 0);
  vote(game, points, points > 0);
  game.swarm = swarming();
  next(game);
}

function next(game: Game) {
  game.round++;
  game.input = "";
  game.air = fullAir(game);
  game.rejected = null;
  game.result = null;
  game.hold = freshHold();
  const last = game.round === game.prompts.length;
  enter(game, last ? "ascent" : "ask");
  if (last) recordDaily(game);
  // As they stop at the next prompt, someone calls where to hold; at the end, the map says the bunker is closing.
  if (!last) someoneSays(game.chat, game.crowd, "human", t().chat.hold, Math.random, 1.6);
  else mapSays(game.chat, t().chat.maps[todaysTheme().id].end);
  if (last) {
    // The end has no zombies after the humans to reach those still to turn.
    release(game.crowd);
    if (humansWon(game)) slay(game.crowd, SLAIN_FROM, SLAIN_WITHIN);
    else overrun(game.crowd, OVERRUN_FROM, OVERRUN_WITHIN, t().ending.you);
  }
}

/** Nothing of the dive is kept but a scored daily dive's depth, so no end screen opens. */
export function leave(game: Game) {
  if (game.phase === "ask" || game.phase === "verdict") recordDaily(game);
  Object.assign(game, createGame());
}

/** The zombies push in on the humans over `dt` seconds, in which the air went from `was` to what is left; someone calls each one that gets in. */
function press(game: Game, was: number, dt: number) {
  const full = fullAir(game);
  const got = game.hold.breaches;
  holdOn(game.hold, game.crowd, { dt, spent: 1 - game.air / full, share: (was - game.air) / full, leader: leads(game), swarm: !!game.swarm });
  // Many get in over a slow answer: someone calls the first, and only now and then another, so the chat is not all that.
  if (game.hold.breaches > got && (got === 0 || Math.random() < 0.25)) someoneSays(game.chat, game.crowd, "human", t().chat.breach, Math.random, 0.2);
}

/** When the air runs out, whatever is typed gets one last chance. */
export function tick(game: Game, dt: number) {
  game.phaseTime += dt;
  tickCrowd(game.crowd, dt);
  game.chat = tickChat(game.chat, dt);
  if (game.leaderIn !== null) game.leaderIn = Math.max(0, game.leaderIn - dt);
  // A round the humans won is not over before the map has killed the zombies, whatever is left of them.
  const ascent = humansWon(game) ? Math.max(RAMP_SECONDS, SLAIN_FROM + SLAIN_WITHIN) : RAMP_SECONDS;
  if (game.phase === "ascent" && game.phaseTime >= ascent && !settling(game.crowd)) enter(game, "done");
  if (game.phase === "drop" && game.phaseTime >= DROP_SECONDS) enter(game, "ask");
  if (game.phase === "lost" && game.phaseTime >= LOST_SECONDS) enter(game, "done");
  if (game.swarm) return tickSwarm(game, game.swarm, dt);
  // No air is used while an answer is being judged: that wait is not the diver's doing.
  if (game.phase !== "ask" || game.judging) return press(game, game.air, dt);
  const was = game.air;
  game.air = Math.max(0, game.air - dt);
  press(game, was, dt);
  if (was > fullAir(game) * CLOSE && game.air <= fullAir(game) * CLOSE) someoneSays(game.chat, game.crowd, "human", t().chat.coming, Math.random, 0);
  if (game.air > 0) return;
  if (game.input.trim()) void attempt(game);
  else fail(game);
}

export function pressEnter(game: Game) {
  if (game.phase === "title") {
    void start(game);
  } else if (game.phase === "ascent" && game.phaseTime > 0.5) {
    // The hold at the ramp can be skipped to the end screen.
    enter(game, "done");
  } else if (game.phase === "done") {
    // Closing the end screen leads back to the title. Not at once, in case Enter was pressed during the ascent.
    if (game.phaseTime > 1) Object.assign(game, createGame());
  } else if (game.phase === "ask" && game.swarm) {
    if (game.input.trim() && game.air > 0) void give(game, game.swarm);
  } else if (game.phase === "ask") {
    if (game.input.trim() && !game.judging) void attempt(game);
  } else if (game.phase === "verdict" && !game.swarm && game.phaseTime > 0.4) {
    next(game);
  }
}
