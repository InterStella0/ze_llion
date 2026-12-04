const API = "https://discord.com/api/v10";
const CLIENT_ID = process.env.ZE_LLION_DISCORD_CLIENT_ID ?? "";
const CLIENT_SECRET = process.env.ZE_LLION_DISCORD_CLIENT_SECRET ?? "";
/** Signing in with Discord takes both; the client id alone lets the game run as an Activity, with no one signed in. */
export const DISCORD_SIGN_IN = !!(CLIENT_ID && CLIENT_SECRET);
export const DISCORD_CLIENT_ID = CLIENT_ID || null;

/** `name` is the name Discord shows, and `username` the unique one, which a ze_llion name is made from. */
export type DiscordUser = { id: string; name: string; username: string };

/** Discord's own page that asks the player to let ze_llion know who they are, and sends them back to `redirect` with a code. */
export function authorizeUrl(redirect: string, state: string): string {
  const query = new URLSearchParams({ client_id: CLIENT_ID, response_type: "code", redirect_uri: redirect, scope: "identify", state, prompt: "none" });
  return `https://discord.com/oauth2/authorize?${query}`;
}

/**
 * Who the player is on Discord, from the code Discord gave them, and the token that lets the page act for them there.
 * A code from inside Discord is swapped without `redirect`; one from the website names where it was sent.
 */
export async function userFrom(code: string, redirect?: string): Promise<{ user: DiscordUser; token: string } | null> {
  const body = new URLSearchParams({ client_id: CLIENT_ID, client_secret: CLIENT_SECRET, grant_type: "authorization_code", code });
  if (redirect) body.set("redirect_uri", redirect);
  const granted = await fetch(`${API}/oauth2/token`, { method: "POST", body }).catch(() => null);
  if (!granted?.ok) return null;
  const { access_token: token } = (await granted.json()) as { access_token: string };
  const res = await fetch(`${API}/users/@me`, { headers: { authorization: `Bearer ${token}` } }).catch(() => null);
  if (!res?.ok) return null;
  const me = (await res.json()) as { id: string; username: string; global_name: string | null };
  return { user: { id: me.id, name: me.global_name || me.username, username: me.username }, token };
}

export const WAITING_MINUTES = 15;
/**
 * Discord users who signed in with Discord but have no account yet, by a token in their cookie: they may make one, or
 * sign in to one they have to link it. Lost on restart, when they sign in with Discord again.
 */
const waiting = new Map<string, { user: DiscordUser; since: number }>();

export function wait(user: DiscordUser): string {
  const now = Date.now();
  for (const [key, entry] of waiting) if (now - entry.since > WAITING_MINUTES * 60_000) waiting.delete(key);
  const token = crypto.randomUUID();
  waiting.set(token, { user, since: now });
  return token;
}

export function waitingUser(token: string | null): DiscordUser | null {
  const entry = token ? waiting.get(token) : undefined;
  return entry && Date.now() - entry.since <= WAITING_MINUTES * 60_000 ? entry.user : null;
}

export function stopWaiting(token: string | null) {
  if (token) waiting.delete(token);
}
