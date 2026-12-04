import { LANGUAGES, type Language } from "../shared/language";
import type { DailyStanding, GamePrompt, Pack, Prompt } from "../shared/types";
import { sql } from "./db";
import { playOf, shuffle, type PromptIndex } from "./game";

/** A day of the daily dive runs from midnight to midnight in UTC+8 (owner, 2026-11-24). */
const DAY_OFFSET_MS = 8 * 60 * 60 * 1000;
/** The day of daily dive #1. */
const FIRST_DAY = "2026-11-24";
export const DAILY_PROMPTS = 10;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export const DAY_MS = 86_400_000;
export const dayOf = (time = Date.now()) => new Date(time + DAY_OFFSET_MS).toISOString().slice(0, 10);
export const numberOf = (day: string) => Math.round((Date.parse(day) - Date.parse(FIRST_DAY)) / DAY_MS) + 1;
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

/** Themes the daily dive, which everyone plays, never asks: too few players know them to start (owner, 2026-12-04). */
const NOT_DAILY = new Set(["language"]);

/** One prompt from each of ten packs, in an order: the same for the same packs, day and language. */
export function pickDaily(packs: Pack[], day: string, language: Language): string[] {
  const random = seeded(`${day}/${language}`);
  const asked = packs
    .filter((pack) => !NOT_DAILY.has(pack.id.slice(PACK_PREFIX[language].length)))
    .map((pack) => ({ ...pack, prompts: pack.prompts.filter((prompt) => playOf(prompt).includes("normal")) }))
    .filter((pack) => pack.prompts.length);
  return shuffle(asked, random)
    .slice(0, DAILY_PROMPTS)
    .map((pack) => `${pack.id}/${pack.prompts[Math.floor(random() * pack.prompts.length)]!.id}`);
}

/** A theme of a written daily dive is an English pack; its Chinese packs have its id after these. */
export const PACK_PREFIX: Record<Language, string> = { en: "", "zh-CN": "zh-", "zh-TW": "tw-" };

/**
 * The day's themes, in the order they are asked: ten English packs that have both Chinese packs, each pack with prompts
 * normal play asks. A pack asked only in swarms is no theme: its prompt would be written for, and asked in, normal play.
 */
export function dailyThemes(packs: Record<Language, Pack[]>, day: string): string[] {
  const has = (language: Language, theme: string) =>
    packs[language].some((pack) => pack.id === PACK_PREFIX[language] + theme && pack.prompts.some((prompt) => playOf(prompt).includes("normal")));
  const themes = packs.en.map((pack) => pack.id).filter((theme) => !NOT_DAILY.has(theme) && has("zh-CN", theme) && has("zh-TW", theme));
  return shuffle(themes, seeded(`${day}/themes`)).slice(0, DAILY_PROMPTS);
}

/** A prompt Claude wrote for a daily dive, in each language. */
export type Written = Record<Language, Prompt>;

/** The written prompts that have not joined their packs yet, each in a pack of its own with its pack's id and name, so they can be judged. */
export async function writtenPacks(packs: Record<Language, Pack[]>): Promise<Pack[]> {
  const rows = await sql`select theme, prompts from daily_prompts where prompts is not null and absorbed_at is null`;
  return rows.flatMap(({ theme, prompts }: { theme: string; prompts: Written }) =>
    LANGUAGES.flatMap((language) => {
      const pack = packs[language].find((one) => one.id === PACK_PREFIX[language] + theme);
      return pack ? [{ id: pack.id, name: pack.name, prompts: [prompts[language]] }] : [];
    }),
  );
}

/**
 * The packs with the written prompts that have not joined them yet among their prompts. Tomorrow's prompts are written
 * while today's still wait for the day to end, so a writer shown only the packs may ask today's set again.
 */
export async function withWritten(packs: Record<Language, Pack[]>): Promise<Record<Language, Pack[]>> {
  const written = await writtenPacks(packs);
  const grown = (pack: Pack): Pack => ({ ...pack, prompts: [...pack.prompts, ...written.filter((one) => one.id === pack.id).flatMap((one) => one.prompts)] });
  return Object.fromEntries(LANGUAGES.map((language) => [language, packs[language].map(grown)])) as Record<Language, Pack[]>;
}

/** The day's prompts, picked the first time they are asked for and then kept. One removed from its pack since is left out. */
export async function dailyPrompts(language: Language, packs: Pack[], index: PromptIndex, day = dayOf()): Promise<GamePrompt[]> {
  await sql`
    insert into daily_sets (day, language, prompts) values (${day}, ${language}, ${pickDaily(packs, day, language)}::jsonb)
    on conflict do nothing`;
  const [row] = await sql`select prompts from daily_sets where day = ${day} and language = ${language}`;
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
