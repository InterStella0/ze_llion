import { expect, test } from "bun:test";
import { SUIT, answerSuit, earned, type DiveRecord } from "./suits";

const dive = (over: Partial<DiveRecord> = {}): DiveRecord => ({ chaos: false, swarm: false, longest: false, divers: 1, ghost: false, host: false, depth: 0, said: [], streak: 0, ...over });
const lamps = (lit: number, of = 10, gems = 0) => Array.from({ length: of }, (_, i) => ({ lit: i < lit, right: i < lit ? 1 : 0, gem: i < gems, suits: [] }));
const one = (over: Partial<DiveRecord["said"][number]>) => ({ lit: true, right: 1, gem: false, suits: [], ...over });

test("a plain dive alone unlocks nothing", () => {
  expect(earned(dive({ depth: 5999, said: lamps(9) }))).toEqual([]);
});

test("each condition unlocks its suit", () => {
  expect(earned(dive({ divers: 2 }))).toEqual([SUIT.crewmate]);
  expect(earned(dive({ depth: 6000 }))).toEqual([SUIT.hadal]);
  expect(earned(dive({ chaos: true, said: lamps(5) }))).toEqual([SUIT.anglerfish]);
  expect(earned(dive({ chaos: true, said: lamps(4) }))).toEqual([]);
  expect(earned(dive({ said: [one({ right: 11 })] }))).toEqual([SUIT.sardine]);
  expect(earned(dive({ said: [one({ right: 10 })] }))).toEqual([]);
  expect(earned(dive({ said: [one({ suits: [SUIT.octopus] })] }))).toEqual([SUIT.octopus]);
  expect(earned(dive({ streak: 7 }))).toEqual([SUIT.daily]);
  expect(earned(dive({ streak: 6 }))).toEqual([]);
  expect(earned(dive({ said: lamps(9, 10, 3) }))).toEqual([SUIT.gilded]);
  expect(earned(dive({ said: lamps(9, 10, 2) }))).toEqual([]);
  expect(earned(dive({ said: lamps(10) }))).toEqual([SUIT.lamplighter]);
  expect(earned(dive({ said: lamps(9, 9) }))).toEqual([]);
  expect(earned(dive({ host: true, divers: 3 }))).toEqual([SUIT.crewmate, SUIT.captain]);
  expect(earned(dive({ host: true, divers: 2 }))).toEqual([SUIT.crewmate]);
  expect(earned(dive({ depth: 10935 }))).toEqual([SUIT.hadal, SUIT.challenger]);
  expect(earned(dive({ depth: 10935, swarm: true }))).toEqual([]);
  expect(earned(dive({ said: Array.from({ length: 5 }, () => one({ took: 3, left: 15 })) }))).toEqual([SUIT.sailfish]);
  expect(earned(dive({ said: [...Array.from({ length: 4 }, () => one({ took: 3, left: 15 })), one({ took: 3.1, left: 14.9 })] }))).toEqual([]);
  expect(earned(dive({ said: [one({ took: 17.5, left: 0.5 })] }))).toEqual([SUIT.lastBreath]);
  expect(earned(dive({ said: [one({ took: 17, left: 1 })] }))).toEqual([]);
  expect(earned(dive({ longest: true, said: lamps(20, 25) }))).toEqual([SUIT.nautilus]);
  expect(earned(dive({ longest: true, said: lamps(19, 25) }))).toEqual([]);
  expect(earned(dive({ said: lamps(20, 25) }))).toEqual([]);
});

test("the new answer words each unlock their suit, in any language the pack knows the answer by", () => {
  expect(answerSuit(["鲸鲨", "whale shark"])).toBe(SUIT.shark);
  expect(answerSuit(["The Little Mermaid"])).toBe(SUIT.mermaid);
  expect(answerSuit(["Pumpkin pie"])).toBe(SUIT.pumpkin);
  expect(answerSuit(["Komodo dragon"])).toBe(SUIT.dragon);
  expect(answerSuit(["Dragonfly"])).toBeUndefined();
});

test("one who only watched unlocks the ghost, and nothing a diver earns", () => {
  expect(earned(dive({ ghost: true, host: true, divers: 3, depth: 11000 }))).toEqual([SUIT.ghost]);
});
