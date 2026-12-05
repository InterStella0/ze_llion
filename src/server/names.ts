import { sql } from "./db";

/**
 * The names of the humans a dive starts with: players on ZE servers, as zellion-scrape last listed them in `ze.playing`
 * (its `run` process refreshes it every 5 minutes). A ZE round is one server's players, so they are the busiest server's first.
 */
export async function playingNames(count: number): Promise<string[]> {
  try {
    const [{ found }] = await sql`select to_regclass('ze.playing') is not null as found`;
    if (!found) return [];
    const rows: { name: string }[] = await sql`select name from ze.playing order by rank limit ${count}`;
    return rows.map((row) => row.name);
  } catch (error) {
    console.log(`names: ${error}`);
    return [];
  }
}
