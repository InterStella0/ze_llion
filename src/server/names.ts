/**
 * The names of the humans a dive starts with: players on ZE servers right now, as zegraph sees them. A ZE round is one
 * server's players, so they are the busiest server's, then the next busiest's while there are too few.
 */
const PLAYING = "https://zegraph.xyz/data/api/communities/all/players/playing";
/** How long the names are kept before they are asked for again. */
const KEPT_MS = 5 * 60_000;
const ASKED_MS = 10_000;
/** The longest name kept: longer ones are cut where they are drawn. */
const LONGEST = 32;

type Playing = { server_id: string; player_detail: { name: string | null; is_anonymous: boolean; hidden_from_others: boolean } };

let kept: { names: string[]; at: number } | null = null;
let asking: Promise<string[]> | null = null;

/** The names of those playing, busiest server first, leaving out anyone anonymous or hidden, each name once. */
export function namesOf(playing: Playing[]): string[] {
  const servers = new Map<string, string[]>();
  for (const { server_id, player_detail: player } of playing) {
    // A name the game server cut in the middle of a letter ends in "\uFFFD", which stands for nothing: it goes, as do runs of spaces.
    const name = player.name?.replace(/[\p{C}\uFFFD]/gu, "").replace(/\s+/g, " ").trim().slice(0, LONGEST);
    if (!name || player.is_anonymous || player.hidden_from_others || name === "Anonymous") continue;
    servers.set(server_id, [...(servers.get(server_id) ?? []), name]);
  }
  const busiest = [...servers.values()].toSorted((a, b) => b.length - a.length);
  return [...new Set(busiest.flat())];
}

async function ask(): Promise<string[]> {
  const res = await fetch(PLAYING, { headers: { "User-Agent": "ze_llion" }, signal: AbortSignal.timeout(ASKED_MS) });
  if (!res.ok) throw new Error(`zegraph said ${res.status}`);
  const { data } = (await res.json()) as { data: Playing[] };
  return namesOf(data);
}

/** Up to `count` names, those kept if they are fresh; none when zegraph cannot be reached and none are kept. */
export async function playingNames(count: number): Promise<string[]> {
  if (!kept || Date.now() - kept.at > KEPT_MS) {
    asking ??= ask()
      .then((names) => {
        if (names.length) kept = { names, at: Date.now() };
        return names;
      })
      .catch(() => kept?.names ?? [])
      .finally(() => (asking = null));
    await asking;
  }
  return (kept?.names ?? []).slice(0, count);
}
