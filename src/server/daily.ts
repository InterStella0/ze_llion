import { PROMPTS_PER_DIVE, type DailyStanding, type GamePrompt, type Pack } from "../shared/types";
import { sql } from "./db";
import { playOf, shuffle, type PromptIndex } from "./game";
import { dayOf, numberOf } from "../shared/day";

export { dayOf, numberOf };
export const DAILY_PROMPTS = PROMPTS_PER_DIVE;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export const isDay = (text: string) => DAY.test(text) && !Number.isNaN(Date.parse(text));

/** The same numbers in [0, 1) for the same seed: Mulberry32, by Tommy Ettinger (public domain). */
export function seeded(seed: string): () => number {
  let state = Number.parseInt(new Bun.CryptoHasher("sha256").update(seed).digest("hex").slice(0, 8), 16);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The day's prompts, in the order they are asked: `DAILY_PROMPTS` of every prompt of the built-in packs that normal play
 * asks, the same for the same packs and day, one of a family while there are others. Everyone plays the same set,
 * whatever their language.
 */
export function pickDaily(packs: Pack[], day: string): string[] {
  const asked = packs.flatMap((pack) =>
    pack.prompts.filter((prompt) => playOf(prompt).includes("normal")).map((prompt) => ({
      id: `${pack.id}/${prompt.id}`,
      family: prompt.family === undefined ? undefined : `${pack.id}/${prompt.family}`,
    })),
  );
  const taken = new Set<string>();
  const [first, held] = [[] as string[], [] as string[]];
  for (const { id, family } of shuffle(asked, seeded(day))) {
    if (family !== undefined && taken.has(family)) held.push(id);
    else first.push(id);
    if (family !== undefined) taken.add(family);
  }
  return [...first, ...held].slice(0, DAILY_PROMPTS);
}

/** The day's prompts, picked the first time they are asked for and then kept. One removed from its pack since is left out. */
export async function dailyPrompts(packs: Pack[], index: PromptIndex, day = dayOf()): Promise<GamePrompt[]> {
  await sql`insert into daily_sets (day, prompts) values (${day}, ${pickDaily(packs, day)}::jsonb) on conflict do nothing`;
  const [row] = await sql`select prompts from daily_sets where day = ${day}`;
  return (row.prompts as string[]).flatMap((id) => index.get(id)?.prompt ?? []);
}

export async function standing(player: string, day = dayOf()): Promise<DailyStanding> {
  const [row] = await sql`select depth from daily_runs where day = ${day} and player = ${player}`;
  return { number: numberOf(day), dived: !!row, depth: row?.depth ?? null };
}

/** The player's first dive of the day claims the scored one. Says whether this dive is it. */
export async function claim(player: string, day = dayOf()): Promise<boolean> {
  const rows = await sql`insert into daily_runs (day, player) values (${day}, ${player}) on conflict do nothing returning player`;
  return rows.length > 0;
}

/** How many days in a row, ending with `day`, the player has dived the daily dive: none if not on `day` itself. */
export async function streakOf(player: string, day = dayOf()): Promise<number> {
  // Counting back from `day`, a day of the streak is as many days back as dives back; past the first gap none is.
  const [row] = await sql`
    select count(*)::int as streak from (
      select ${day}::date - day as back, row_number() over (order by day desc) - 1 as n
      from daily_runs where player = ${player} and day <= ${day}::date
    ) runs
    where back = n`;
  return row.streak;
}

/** Keeps the depth of the scored dive, once. */
export async function record(player: string, day: string, depth: number) {
  await sql`update daily_runs set depth = ${depth} where day = ${day} and player = ${player} and depth is null`;
}

/**
 * The share, in whole percent, of the others whose scored dive of `day` has ended that the player's went deeper than: a
 * tie is not beaten. Null until the player's has ended, or while no one else's has.
 */
export async function beaten(player: string, day: string): Promise<number | null> {
  const [row] = await sql`
    select count(*) filter (where runs.depth < mine.depth)::int as below, count(*)::int as others
    from daily_runs runs, (select depth from daily_runs where day = ${day} and player = ${player} and depth is not null) mine
    where runs.day = ${day} and runs.player <> ${player} and runs.depth is not null`;
  return row && row.others ? Math.floor((100 * row.below) / row.others) : null;
}

/** Keeps what the end screen of the player's scored dive of `day` shares, if they dived it, in place of their last. */
export async function keepCard(player: string, day: string, picture: Uint8Array, text: string) {
  await sql`
    insert into daily_cards (player, day, picture, text)
    select ${player}, ${day}, ${picture}, ${text} where exists (select from daily_runs where day = ${day} and player = ${player})
    on conflict (player) do update set day = excluded.day, picture = excluded.picture, text = excluded.text`;
}

export async function cardOf(player: string, day = dayOf()): Promise<{ picture: Uint8Array<ArrayBuffer>; text: string } | null> {
  const [row] = await sql`select picture, text from daily_cards where player = ${player} and day = ${day}`;
  return row ?? null;
}
