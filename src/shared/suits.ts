/**
 * Suits by the number the game knows each by, which is only ever added to. The first `COLOR_SUITS` only change the
 * diver's colour, and everyone has them; the rest are unlocked by what a player does in a dive.
 */
export const COLOR_SUITS = 10;
export const SUIT = {
  christmas: 10, crewmate: 11, sardine: 12, hadal: 13, anglerfish: 14, ghost: 15, octopus: 16, daily: 17,
  jellyfish: 18, pirate: 19, narwhal: 20, gilded: 21, lamplighter: 22, captain: 23, candy: 24, challenger: 25,
  shark: 26, mermaid: 27, pumpkin: 28, dragon: 29, sailfish: 30, lastBreath: 31, nautilus: 32,
} as const;
export const SUITS = 33;

/** A right answer unlocks the suit when its spelling, or another the pack knows it by, has the word: so in every language. */
export const ANSWER_SUITS = [
  { suit: SUIT.christmas, word: /\bchristmas\b/i },
  { suit: SUIT.octopus, word: /\boctopus\b/i },
  { suit: SUIT.jellyfish, word: /\bjellyfish\b/i },
  { suit: SUIT.pirate, word: /\bpirate\b/i },
  { suit: SUIT.narwhal, word: /\bnarwhal\b/i },
  { suit: SUIT.candy, word: /\bcandy\b/i },
  { suit: SUIT.shark, word: /\bshark\b/i },
  { suit: SUIT.mermaid, word: /\bmermaid\b/i },
  { suit: SUIT.pumpkin, word: /\bpumpkin\b/i },
  { suit: SUIT.dragon, word: /\bdragon\b/i },
];

/** Where the hadal zone begins, as `ZONES` in src/web/depth.ts has it. */
const HADAL_DEPTH = 6000;
const SARDINE_ANSWERS = 10;
const ANGLERFISH_LAMPS = 5;
const DAILY_STREAK = 7;
const GILDED_GEMS = 3;
/** As many prompts as a dive alone, or a room's dive in "deepest" or "swarm", has. */
const LAMPLIGHTER_LAMPS = 10;
const CAPTAIN_DIVERS = 3;
/** The bottom of the Challenger Deep, the deepest point of the sea: past it only a dive of nothing but gems goes. */
const CHALLENGER_DEPTH = 10935;
const SAILFISH_ANSWERS = 5;
const SAILFISH_SECONDS = 3;
const LAST_BREATH_SECONDS = 1;
const NAUTILUS_LAMPS = 20;

/** A dive as the player saw it end. */
export type DiveRecord = {
  chaos: boolean;
  /** A swarm, whose many answers to each prompt take a diver far deeper than any other dive. */
  swarm: boolean;
  /** A room's dive in "longest", which goes on while the diver has hearts. */
  longest: boolean;
  /** How many dived it, the player among them; 1 alone. */
  divers: number;
  /** The player only watched it. */
  ghost: boolean;
  /** The player was the room's host as it ended. */
  host: boolean;
  depth: number;
  /**
   * By prompt: whether its lamp was lit, how many right answers were given to it, whether the one answer was a gem (never
   * in a swarm), and the suits they unlock. For a right answer outside a swarm, the seconds of air it `took` and those `left`.
   */
  said: { lit: boolean; right: number; gem: boolean; suits: number[]; took?: number; left?: number }[];
  /** For a daily dive, the days in a row the player has dived it, this one among them; otherwise 0. */
  streak: number;
};

/** The suits a dive unlocks, whether or not the player has them already. */
export function earned(dive: DiveRecord): number[] {
  const suits = new Set(dive.said.flatMap((one) => one.suits));
  if (dive.ghost) suits.add(SUIT.ghost);
  else {
    if (dive.divers >= 2) suits.add(SUIT.crewmate);
    if (dive.depth >= HADAL_DEPTH && !dive.swarm) suits.add(SUIT.hadal);
    if (dive.chaos && dive.said.filter((one) => one.lit).length >= ANGLERFISH_LAMPS) suits.add(SUIT.anglerfish);
    if (dive.said.filter((one) => one.gem).length >= GILDED_GEMS) suits.add(SUIT.gilded);
    if (dive.said.length >= LAMPLIGHTER_LAMPS && dive.said.every((one) => one.lit)) suits.add(SUIT.lamplighter);
    if (dive.host && dive.divers >= CAPTAIN_DIVERS) suits.add(SUIT.captain);
    if (dive.depth >= CHALLENGER_DEPTH && !dive.swarm) suits.add(SUIT.challenger);
    if (dive.said.filter((one) => one.took !== undefined && one.took <= SAILFISH_SECONDS).length >= SAILFISH_ANSWERS) suits.add(SUIT.sailfish);
    if (dive.said.some((one) => one.left !== undefined && one.left < LAST_BREATH_SECONDS)) suits.add(SUIT.lastBreath);
    if (dive.longest && dive.said.filter((one) => one.lit).length >= NAUTILUS_LAMPS) suits.add(SUIT.nautilus);
  }
  if (dive.said.some((one) => one.right > SARDINE_ANSWERS)) suits.add(SUIT.sardine);
  if (dive.streak >= DAILY_STREAK) suits.add(SUIT.daily);
  return [...suits].sort((a, b) => a - b);
}

/** The suit a right answer unlocks, from every spelling it is known by. */
export function answerSuit(spellings: string[]): number | undefined {
  return ANSWER_SUITS.find(({ word }) => spellings.some((spelling) => word.test(spelling)))?.suit;
}
