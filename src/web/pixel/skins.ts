// All rights reserved, not under the AGPL: see ASSETS.md. The troll and the brawler belong to their owners (fanart.ts).
import { SUITS } from "../../shared/suits";
import { FANART } from "./fanart";
import { SPRITE_COLORS } from "./frame";
import { BRONZE, HUMANS, type Human } from "./humans";

/** Everyone a player can be: the humans, and the fan art's. */
export const PEOPLE: Record<keyof typeof HUMANS | keyof typeof FANART, Human> = { ...HUMANS, ...FANART };
export type PersonKind = keyof typeof PEOPLE;

/**
 * A suit is one of the people in colours of its own: `swap` recolours the characters of their rows (what it leaves is
 * as drawn), and `glow`, when given, is the character that glows in place of theirs.
 */
export type Skin = { kind: PersonKind; swap?: Record<string, string>; glow?: string };

// The armoured human's plates (2 to 6), pack and belt (r, R), and visor (G, l, m).
const TEAL_VISOR = { G: "t", l: "T", m: "m" };
const AMBER_VISOR = { G: "o", l: "a", m: "c" };
// The chrome trooper's plates (5, 6, 7, w) and visor (o, a, c).
const TEAL_GLASS = { o: "t", a: "T", c: "m" };

/** By the suit's number, as `SUIT` in src/shared/suits.ts has them. */
export const SKINS: Skin[] = [
  { kind: "armoured" }, // steel
  { kind: "armoured", swap: { "2": "1", "3": "2", "4": "t", "5": "T", "6": "m" } }, // teal
  { kind: "shark" }, // pale
  { kind: "hooded" }, // green
  { kind: "hooded", swap: { "2": "r", "3": "v", "4": "v", "5": "x", "6": "x", G: "x", g: "v" } }, // violet
  { kind: "shark", swap: { w: "c", "7": "x" } }, // rose
  { kind: "chrome", swap: { "5": "o", "6": "a", "7": "a", w: "c", ...TEAL_GLASS } }, // yellow
  { kind: "shark", swap: { w: "m", "7": "T" } }, // mint
  { kind: "armoured", swap: { "2": "1", "3": "g", "4": "g", "5": "G", "6": "l", ...AMBER_VISOR } }, // lime
  { kind: "chrome" }, // white
  { kind: "hooded", swap: { "2": "r", "3": "R", "4": "R", "5": "x", "6": "x", G: "7", g: "6" } }, // christmas
  { kind: "armoured", swap: { "2": "1", "3": "r", "4": "r", "5": "R", "6": "x", r: "2", R: "4", ...TEAL_VISOR } }, // crewmate
  { kind: "shark", swap: { "7": "6" } }, // sardine
  { kind: "armoured", swap: { "2": "1", "3": "1", "4": "2", "5": "3", "6": "4", ...TEAL_VISOR } }, // hadal
  { kind: "hooded", swap: { "2": "1", "3": "t", "4": "t", "5": "T", "6": "m", G: "2", g: "1" } }, // anglerfish
  { kind: "chrome", swap: { "1": "6", "2": "6", "4": "6", "5": "7", "6": "7", "7": "w", o: "m", a: "m", c: "w", R: "7", g: "6", G: "7" } }, // ghost
  { kind: "shark", swap: { w: "x", "7": "v" } }, // octopus
  { kind: "chrome", swap: { "5": "r", "6": "R", "7": "o", w: "a", ...TEAL_GLASS } }, // daily diver
  { kind: "chrome", swap: { "5": "v", "6": "x", "7": "c", w: "c", ...TEAL_GLASS } }, // jellyfish
  { kind: "hooded", swap: { "2": "1", "3": "2", "4": "r", "5": "R", "6": "o", G: "R", g: "r", "7": "a" } }, // pirate
  { kind: "shark", swap: { w: "7", "7": "6" } }, // narwhal
  { kind: "chrome", swap: { "5": "R", "6": "o", "7": "a", w: "c", o: "3", a: "4", c: "6" } }, // gilded
  { kind: "hooded", swap: { w: "a", G: "o", g: "R" }, glow: "a" }, // lamplighter
  { kind: "armoured", swap: { "6": "a", R: "o", r: "R" } }, // captain
  { kind: "shark", swap: { "7": "x" } }, // candy
  { kind: "brawler" }, // challenger
  { kind: "shark", swap: { w: "6", "7": "5" } }, // shark
  { kind: "brawler", swap: { "2": "r", "3": "R", "4": "o" } }, // mermaid
  { kind: "troll", swap: { w: "o", "7": "R" } }, // pumpkin
  { kind: "armoured", swap: { "2": "1", "3": "g", "4": "g", "5": "G", "6": "l", R: "x", ...AMBER_VISOR } }, // dragon
  { kind: "chrome", swap: { "5": "4", "6": "5", "7": "6", w: "7" } }, // sailfish
  { kind: "troll" }, // last breath
  { kind: "armoured", swap: { "2": "r", "3": "R", "4": "o", "5": "a", "6": "c", r: "2", R: "4", ...TEAL_VISOR } }, // nautilus
];
/** Not a suit: the armoured human in dull bronze, as `BRONZE` has it. */
export const BRONZE_SKIN: Skin = { kind: "armoured", swap: BRONZE };

/** The skin of a suit, any number wrapping round to one the game knows. */
export const skinOf = (suit: number): Skin => SKINS[((suit % SUITS) + SUITS) % SUITS]!;

/** `rows` in a skin's colours. */
export function dress(rows: string[], skin: Skin): string[] {
  const swap = skin.swap;
  return swap ? rows.map((row) => row.replace(/[^.]/g, (char) => swap[char] ?? char)) : rows;
}

/** The colour that stands for a suit, as by a name on the end screen: its commonest beside the outline and the darks. */
export const SUIT_COLORS = SKINS.map((skin) => {
  const count = new Map<string, number>();
  for (const char of dress(PEOPLE[skin.kind].frames[0]!, skin).join("")) if (!".012".includes(char)) count.set(char, (count.get(char) ?? 0) + 1);
  return SPRITE_COLORS[[...count].sort((a, b) => b[1] - a[1])[0]![0]]!;
});

/** The character that glows on someone in a skin. */
export const glowOf = (skin: Skin) => skin.glow ?? PEOPLE[skin.kind].glow;
