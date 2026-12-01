import type { PackSummary, Play } from "../shared/types";
import { sql } from "./db";
import { countPlays, unmarkedPlay } from "./game";

/**
 * The columns `summaries` reads, for each prompt of a query over packs joined to their prompts (as `prompt`): its own
 * `play`, and how many answers it has and how many of them are common or familiar, which `unmarkedPlay` needs without one.
 */
export const PROMPT_COUNTS = sql`
  prompt->'play' as play, jsonb_array_length(prompt->'answers') as answers,
  (select count(*)::int from jsonb_array_elements(prompt->'answers') as answer where answer->>'tier' in ('common', 'familiar')) as known`;

export type PromptRow = { id: string; name: string; play: Play[] | null; answers: number; known: number };

/** A row for each prompt, a pack's rows together, made into one summary for each pack, in the order the packs came. */
export function summaries<Row extends PromptRow>(rows: Row[]): (Omit<Row, "play" | "answers" | "known"> & Pick<PackSummary, "prompts" | "plays">)[] {
  const packs = new Map<string, { row: Row; plays: Play[][] }>();
  for (const row of rows) {
    const plays = row.play ?? unmarkedPlay(row.answers, row.known);
    const pack = packs.get(row.id);
    if (pack) pack.plays.push(plays);
    else packs.set(row.id, { row, plays: [plays] });
  }
  return [...packs.values()].map(({ row: { play, answers, known, ...rest }, plays }) => ({ ...rest, ...countPlays(plays) }));
}
