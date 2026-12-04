import { afterAll, expect, test } from "bun:test";
import type { Pack } from "../shared/types";
import { DAILY_PROMPTS, beaten, claim, dailyPrompts, dayOf, numberOf, pickDaily, record, standing, streakOf } from "./daily";
import { migrate, sql } from "./db";
import { buildIndex } from "./game";

// These tests need the database (`DATABASE_URL`). They use a day far in the past, whose rows are removed afterwards.
await migrate();
const DAY = "1999-01-01";
const player = `test${crypto.randomUUID()}`;

afterAll(async () => {
  await sql`delete from daily_sets where day = ${DAY}`;
  await sql`delete from daily_runs where day = ${DAY}`;
  await sql`delete from daily_runs where player = ${streaker}`;
  await sql`delete from daily_runs where day = ${RANKED_DAY}`;
});
const RANKED_DAY = "1999-03-01";
const streaker = `test${crypto.randomUUID()}`;

const packs: Pack[] = Array.from({ length: 13 }, (_, p) => ({
  id: `pack${p}`,
  name: `Pack ${p}`,
  prompts: Array.from({ length: 30 }, (_, q) => ({ id: `q${q}`, text: `Prompt ${q}`, answers: [{ text: "a", tier: "common" as const }, { text: "b", tier: "gem" as const }] })),
}));

test("a day runs from midnight to midnight in UTC+8", () => {
  expect(dayOf(Date.parse("2026-11-24T15:59:59Z"))).toBe("2026-11-24");
  expect(dayOf(Date.parse("2026-11-24T16:00:00Z"))).toBe("2026-11-25");
  expect(numberOf("2026-11-24")).toBe(1);
  expect(numberOf("2027-11-24")).toBe(366);
});

test("the daily dive asks one prompt from each of seven packs, the same all day and different the next", () => {
  const today = pickDaily(packs, "2026-11-24", "en");
  expect(today).toHaveLength(DAILY_PROMPTS);
  expect(new Set(today.map((id) => id.split("/")[0])).size).toBe(DAILY_PROMPTS);
  expect(pickDaily(packs, "2026-11-24", "en")).toEqual(today);
  expect(pickDaily(packs, "2026-11-25", "en")).not.toEqual(today);
});

test("the daily dive never asks the language pack, in any language", () => {
  const chinese = packs.slice(0, 11).map((pack, p) => ({ ...pack, id: p ? `zh-${pack.id}` : "zh-language" }));
  for (const day of ["2026-11-24", "2026-11-25", "2026-11-26"]) expect(pickDaily(chinese, day, "zh-CN").some((id) => id.startsWith("zh-language/"))).toBe(false);
});

test("the daily dive never asks a prompt asked only in swarms", () => {
  const swarmOnly = (pack: Pack, all: boolean): Pack => ({ ...pack, prompts: pack.prompts.map((prompt, q) => (all || q ? { ...prompt, play: ["swarm" as const] } : prompt)) });
  // Three packs ask nothing outside a swarm, and the rest only their first prompt.
  const marked = packs.map((pack, p) => swarmOnly(pack, p < 3));
  for (const day of ["2026-11-24", "2026-11-25", "2026-11-26"]) {
    const asked = pickDaily(marked, day, "en");
    expect(asked).toHaveLength(DAILY_PROMPTS);
    expect(asked.every((id) => id.endsWith("/q0") && !["pack0/", "pack1/", "pack2/"].some((pack) => id.startsWith(pack)))).toBe(true);
  }
});

test("the day's prompts are kept once picked, so a pack changed during the day changes nothing", async () => {
  const first = await dailyPrompts("en", packs, buildIndex(packs), DAY);
  const grown = packs.map((pack) => ({ ...pack, prompts: [...pack.prompts, ...pack.prompts.map((prompt) => ({ ...prompt, id: `${prompt.id}x` }))] }));
  expect(await dailyPrompts("en", grown, buildIndex(grown), DAY)).toEqual(first);
});

test("only the first dive of the day is scored, and its depth is kept once", async () => {
  expect(await standing(player, DAY)).toEqual({ number: numberOf(DAY), dived: false, depth: null });
  expect(await claim(player, DAY)).toBe(true);
  expect(await claim(player, DAY)).toBe(false);
  expect(await standing(player, DAY)).toMatchObject({ dived: true, depth: null });
  await record(player, DAY, 840);
  await record(player, DAY, 11000);
  expect(await standing(player, DAY)).toMatchObject({ dived: true, depth: 840 });
});

test("a streak counts the days in a row dived up to the day, and none if that day was not dived", async () => {
  for (const day of ["1999-02-01", "1999-02-03", "1999-02-04", "1999-02-05"]) await claim(streaker, day);
  expect(await streakOf(streaker, "1999-02-05")).toBe(3);
  expect(await streakOf(streaker, "1999-02-04")).toBe(2);
  expect(await streakOf(streaker, "1999-02-01")).toBe(1);
  expect(await streakOf(streaker, "1999-02-06")).toBe(0);
});

test("a scored dive beats the share of the day's other ended dives it went deeper than, ties not counted", async () => {
  const me = `test${crypto.randomUUID()}`;
  await claim(me, RANKED_DAY);
  expect(await beaten(me, RANKED_DAY)).toBeNull();
  await record(me, RANKED_DAY, 3000);
  expect(await beaten(me, RANKED_DAY)).toBeNull();
  // A shallower dive, a tie, a deeper one, and one not ended yet.
  for (const [depth, n] of [[1000, 1], [3000, 2], [5000, 3], [null, 4]] as const) {
    await claim(`${me}-${n}`, RANKED_DAY);
    if (depth !== null) await record(`${me}-${n}`, RANKED_DAY, depth);
  }
  expect(await beaten(me, RANKED_DAY)).toBe(33);
  expect(await beaten(`${me}-3`, RANKED_DAY)).toBe(100);
});
