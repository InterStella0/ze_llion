import type { Answer, Pack, Play, Tier } from "../shared/types";
import { sql } from "./db";
import { validatePack } from "./packs";

/** The pack built from the schema `ze`, which the zellion-scrape repo fills: its id among the built-in packs. */
export const ZE_PACK = { id: "ze", name: "Zombie Escape" } as const;

type Row = { id: string; text: string; play: Play[] | null; answers: { text: string; aliases: string[]; tier: Tier }[] };

/**
 * The approved ZE prompts that have answers, as one English pack; null while the schema is not there. A prompt
 * `validatePack` refuses on its own (fewer than two answers, no gem…) is left out and said in the log.
 */
export async function loadZePack(): Promise<Pack | null> {
  const [{ found }] = await sql`select to_regclass('ze.prompts') is not null as found`;
  if (!found) return null;
  const rows: Row[] = await sql`
    select p.id, p.text, p.play,
           coalesce(json_agg(json_build_object('text', a.text, 'aliases', a.aliases, 'tier', a.tier) order by a.weight desc, a.text)
                    filter (where a.text is not null), '[]') as answers
    from ze.prompts p left join ze.answers a on a.prompt_id = p.id
    where p.status = 'approved' and not p.template
    group by p.id order by p.num`;
  const prompts = [];
  for (const row of rows) {
    const answers: Answer[] = row.answers.map(({ text, aliases, tier }) => (aliases.length ? { text, aliases, tier } : { text, tier }));
    const prompt = { id: row.id, text: row.text, ...(row.play ? { play: row.play } : {}), answers };
    if (!answers.length) continue;
    const problems = validatePack({ ...ZE_PACK, prompts: [prompt] });
    if (problems.length) console.log(`ze: left out "${row.text}": ${problems.join("; ")}`);
    else prompts.push(prompt);
  }
  return prompts.length ? { ...ZE_PACK, prompts } : null;
}
