import { expect, test } from "bun:test";
import { SUIT, earned, type DiveRecord } from "./suits";

const dive = (over: Partial<DiveRecord> = {}): DiveRecord => ({ chaos: false, divers: 1, ghost: false, depth: 0, said: [], streak: 0, ...over });
const lamps = (lit: number, of = 10) => Array.from({ length: of }, (_, i) => ({ lit: i < lit, right: i < lit ? 1 : 0, suits: [] }));

test("a plain dive alone unlocks nothing", () => {
  expect(earned(dive({ depth: 5999, said: lamps(10) }))).toEqual([]);
});

test("each condition unlocks its suit", () => {
  expect(earned(dive({ divers: 2 }))).toEqual([SUIT.crewmate]);
  expect(earned(dive({ depth: 6000 }))).toEqual([SUIT.hadal]);
  expect(earned(dive({ chaos: true, said: lamps(5) }))).toEqual([SUIT.anglerfish]);
  expect(earned(dive({ chaos: true, said: lamps(4) }))).toEqual([]);
  expect(earned(dive({ said: [{ lit: true, right: 11, suits: [] }] }))).toEqual([SUIT.sardine]);
  expect(earned(dive({ said: [{ lit: true, right: 10, suits: [] }] }))).toEqual([]);
  expect(earned(dive({ said: [{ lit: true, right: 1, suits: [SUIT.octopus] }] }))).toEqual([SUIT.octopus]);
  expect(earned(dive({ streak: 7 }))).toEqual([SUIT.daily]);
  expect(earned(dive({ streak: 6 }))).toEqual([]);
});

test("one who only watched unlocks the ghost, and nothing a diver earns", () => {
  expect(earned(dive({ ghost: true, divers: 3 }))).toEqual([SUIT.ghost]);
});
