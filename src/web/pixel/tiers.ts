import { TIERS } from "../../shared/types";

/**
 * Each tier's colours, the commonest first: the top, middle and bottom rows of an answer in it, as loot is coloured, from
 * steel grey through green, teal and rose to a Solo's gold. `glow` is how brightly an answer in it shines.
 */
const INKS = [
  { top: 7, middle: 7, bottom: 6, glow: 60 },
  { top: 21, middle: 21, bottom: 20, glow: 120 },
  { top: 11, middle: 10, bottom: 9, glow: 190 },
  { top: 18, middle: 18, bottom: 13, glow: 220 },
  { top: 16, middle: 15, bottom: 14, glow: 255 },
];

/** The highest tier `rarity` points reach, 0 the commonest: a swarm's sum past a Solo's is a Solo. */
export const tierOf = (rarity: number) => Math.max(0, Object.values(TIERS).filter((points) => points <= rarity).length - 1);

/** The colour of each row of an answer `tall` rows high in the tier of `rarity`. */
export const tierInk = (rarity: number, tall: number) => {
  const { top, middle, bottom } = INKS[tierOf(rarity)]!;
  return (row: number) => (row < tall * 0.22 ? top : row < tall * 0.8 ? middle : bottom);
};
/** The colour of the words that name the tier. */
export const tierNote = (rarity: number) => INKS[tierOf(rarity)]!.middle;
export const tierGlow = (rarity: number) => INKS[tierOf(rarity)]!.glow;
