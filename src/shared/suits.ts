/**
 * Suits by the number the game knows each by, which is only ever added to. The first `COLOR_SUITS` only change the
 * diver's colour, and everyone has them; the rest are unlocked by what a player does in a dive.
 */
export const COLOR_SUITS = 10;
export const SUIT = { christmas: 10, crewmate: 11, sardine: 12, hadal: 13, anglerfish: 14, ghost: 15, octopus: 16, daily: 17 } as const;
export const SUITS = 18;

/** A right answer unlocks the suit when its spelling, or another the pack knows it by, has the word: so in every language. */
export const ANSWER_SUITS = [
  { suit: SUIT.christmas, word: /\bchristmas\b/i },
  { suit: SUIT.octopus, word: /\boctopus\b/i },
];

/** Where the hadal zone begins, as `ZONES` in src/web/depth.ts has it. */
const HADAL_DEPTH = 6000;
const SARDINE_ANSWERS = 10;
const ANGLERFISH_LAMPS = 5;
const DAILY_STREAK = 7;

/** A dive as the player saw it end. */
export type DiveRecord = {
  chaos: boolean;
  /** How many dived it, the player among them; 1 alone. */
  divers: number;
  /** The player only watched it. */
  ghost: boolean;
  depth: number;
  /** By prompt: whether its lamp was lit, how many right answers were given to it, and the suits they unlock. */
  said: { lit: boolean; right: number; suits: number[] }[];
  /** For a daily dive, the days in a row the player has dived it, this one among them; otherwise 0. */
  streak: number;
};

/** The suits a dive unlocks, whether or not the player has them already. */
export function earned(dive: DiveRecord): number[] {
  const suits = new Set(dive.said.flatMap((one) => one.suits));
  if (dive.ghost) suits.add(SUIT.ghost);
  else {
    if (dive.divers >= 2) suits.add(SUIT.crewmate);
    if (dive.depth >= HADAL_DEPTH) suits.add(SUIT.hadal);
    if (dive.chaos && dive.said.filter((one) => one.lit).length >= ANGLERFISH_LAMPS) suits.add(SUIT.anglerfish);
  }
  if (dive.said.some((one) => one.right > SARDINE_ANSWERS)) suits.add(SUIT.sardine);
  if (dive.streak >= DAILY_STREAK) suits.add(SUIT.daily);
  return [...suits].sort((a, b) => a - b);
}

/** The suit a right answer unlocks, from every spelling it is known by. */
export function answerSuit(spellings: string[]): number | undefined {
  return ANSWER_SUITS.find(({ word }) => spellings.some((spelling) => word.test(spelling)))?.suit;
}
