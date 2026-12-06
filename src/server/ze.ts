import type { Answer, Pack, Play, Tier, ZeData, ZePrompt, ZeSource } from "../shared/types";
import { sql } from "./db";
import { validatePack } from "./packs";

/** The pack built from the schema `ze`, which the zellion-scrape repo fills: its id among the built-in packs. */
export const ZE_PACK = { id: "ze", name: "Zombie Escape" } as const;

type Row = { id: string; text: string; play: Play[] | null; answers: { text: string; aliases: string[]; tier: Tier }[] };

/**
 * A template's text as a pattern its filled-in prompts match: "___" stands for anything, and "a ___" takes "an" too
 * ("Which ZE map spawns a ___?" matches "Which ZE map spawns an M249?").
 */
export function templatePattern(text: string): RegExp {
  const parts = text.split("___").map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\ba $/i, "an? "));
  return new RegExp(`^${parts.join(".+")}$`, "i");
}

/**
 * The approved ZE prompts that have answers, as one English pack; null while the schema is not there. A prompt
 * `validatePack` refuses on its own (fewer than two answers, no gem…) is left out and said in the log. A prompt that
 * fills in a template's blank, whatever the template's status, has the template's id as its family.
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
  const templates: { id: string; text: string }[] = await sql`select id, text from ze.prompts where template order by num`;
  const patterns = templates.filter(({ text }) => text.includes("___")).map(({ id, text }) => ({ id, pattern: templatePattern(text) }));
  const prompts = [];
  for (const row of rows) {
    const answers: Answer[] = row.answers.map(({ text, aliases, tier }) => (aliases.length ? { text, aliases, tier } : { text, tier }));
    const prompt = { id: row.id, text: row.text, ...(row.play ? { play: row.play } : {}), answers };
    if (!answers.length) continue;
    const problems = validatePack({ ...ZE_PACK, prompts: [prompt] });
    const family = patterns.find(({ pattern }) => pattern.test(row.text))?.id;
    if (problems.length) console.log(`ze: left out "${row.text}": ${problems.join("; ")}`);
    else prompts.push(family === undefined ? prompt : { ...prompt, family });
  }
  return prompts.length ? { ...ZE_PACK, prompts } : null;
}

/** The statuses a person can give a ZE prompt from the admin page. */
const STATUSES = ["proposed", "approved", "dropped"] as const;
type Status = (typeof STATUSES)[number];
export const isZeStatus = (status: unknown): status is Status => STATUSES.includes(status as Status);

/** Every source with how its last refresh went and how many prompts use it, and every prompt; empty while the schema is not there. */
export async function listZe(): Promise<ZeData> {
  const [{ found }] = await sql`select to_regclass('ze.sources') is not null as found`;
  if (!found) return { sources: [], prompts: [] };
  const sources: ZeSource[] = await sql`
    select s.name, s.label, s.every::text as every, s.requested_at is not null as requested,
           s.started_at > coalesce(s.finished_at, '-infinity') as running,
           s.finished_at as "finishedAt", s.ok, coalesce(case when s.ok is false then s.error else s.summary end, '') as result,
           (select count(*)::int from ze.prompts p where s.name = any(p.sources)) as "usedBy"
    from ze.sources s order by s.name`;
  const prompts: ZePrompt[] = await sql`
    select p.id, p.num, p.text, p.status, p.sources, p.template, p.query is not null as "hasQuery",
           (select count(*)::int from ze.answers a where a.prompt_id = p.id) as answers
    from ze.prompts p order by p.num`;
  return { sources, prompts };
}

/** Asks zellion-scrape to refresh a source now; false when there is no such source or it is already running. */
export async function requestRefresh(name: string): Promise<boolean> {
  const rows = await sql`
    update ze.sources set requested_at = now()
    where name = ${name} and not coalesce(started_at > coalesce(finished_at, '-infinity'), false) returning name`;
  return rows.length > 0;
}

export async function setZeStatus(id: string, status: Status): Promise<boolean> {
  return (await sql`update ze.prompts set status = ${status} where id = ${id} returning id`).length > 0;
}

/** Changes whenever zellion-scrape builds a prompt's answers: the pack is loaded again when it does. */
export async function zeBuiltAt(): Promise<string> {
  const [{ found }] = await sql`select to_regclass('ze.prompts') is not null as found`;
  if (!found) return "";
  const [{ at }] = await sql`select coalesce(max(built_at)::text, '') as at from ze.prompts`;
  return at;
}
